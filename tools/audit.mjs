// 真实站点审计：列表 → 封面 → 详情 → 播放/章节 → 搜索。
// 使用官方 source-runner 的 Park 运行时；插件只是临时复制进它的 assets/sources，审计后删除。
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const APP = process.env.PARK_APP
  ? path.resolve(process.env.PARK_APP)
  : path.resolve(ROOT, '..', 'asmr-one-plugin', 'ref', 'hp');
const RUNNER = path.join(APP, 'tools', 'source-runner', 'host.mjs');
const SOURCES = path.join(APP, 'assets', 'sources');
const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36';
const CONCURRENCY = Math.max(1, Number(process.argv.find(arg => arg.startsWith('--c='))?.slice(4) || 2));
const ONLY = process.argv.find(arg => arg.startsWith('--only='))?.slice(7);
const WRITE = process.argv.find(arg => arg.startsWith('--write='))?.slice(8);
const WRITE_PASS = process.argv.includes('--write-pass');
const ALLOW_FAIL = process.argv.includes('--allow-fail');

if (!fs.existsSync(RUNNER)) {
  console.error(`找不到官方 source-runner：${RUNNER}\n设置 PARK_APP 指向 HentaiPark 源码目录。`);
  process.exit(2);
}

const host = await import(pathToFileURL(RUNNER).href);
const {loadSource, probeImage} = host;

const keys = ONLY
  ? ONLY.split(',').map(value => value.trim()).filter(Boolean)
  : fs.readdirSync(path.join(ROOT, 'sources'), {withFileTypes: true})
      .filter(entry => entry.isFile() && entry.name.endsWith('.js'))
      .map(entry => entry.name.replace(/\.js$/, ''))
      .sort();

async function probeMedia(url, headers = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      headers: {'User-Agent': UA, range: 'bytes=0-2047', ...headers},
      signal: controller.signal,
    });
    const type = response.headers.get('content-type') || '';
    const bytes = Number(response.headers.get('content-length') || 0);
    try { await response.arrayBuffer(); } catch (_) {}
    return {status: response.status, type, bytes};
  } catch (error) {
    return {status: 0, type: '', bytes: 0, error: String(error?.message || error)};
  } finally {
    clearTimeout(timer);
  }
}

function stageOf(source, manifest) {
  const capabilities = manifest.capabilities || {};
  if (capabilities.videos || typeof source.videos === 'function') return 'videos';
  if (capabilities.webVideo || typeof source.webVideo === 'function') return 'webVideo';
  if (capabilities.chapter || typeof source.chapter === 'function') return 'chapter';
  if (capabilities.textChapter || typeof source.textChapter === 'function') return 'textChapter';
  return 'none';
}

async function audit(key) {
  const file = path.join(ROOT, 'sources', key + '.js');
  if (!fs.existsSync(file)) return {key, ok: false, stage: 'file', why: 'sources/' + key + '.js 不存在'};
  const stamp = `__audit_${key}.js`;
  const target = path.join(SOURCES, stamp);
  fs.copyFileSync(file, target);
  let loaded;
  try {
    loaded = await loadSource(stamp);
  } catch (error) {
    fs.rmSync(target, {force: true});
    return {key, ok: false, stage: 'load', why: String(error?.message || error).slice(0, 180)};
  }
  fs.rmSync(target, {force: true});

  const manifest = loaded.manifest || {};
  const source = loaded.def || {};
  const capabilities = manifest.capabilities || {};
  const result = {
    key,
    type: manifest.type || source.type || '',
    category: manifest.category || source.category || '',
    capabilities,
    ok: false,
    stage: '',
    why: '',
    counts: {},
  };

  try {
    const feedKey = manifest.defaultFeed || manifest.feeds?.[0]?.key;
    if (!feedKey) throw new Error('没有声明 feeds');
    const page = await loaded.call('feed', feedKey, {page: 1});
    const items = (page.items || []).filter(item => item && item.id);
    result.counts.feed = items.length;
    if (items.length < 4) throw new Error(`列表条目不足 4 条（${items.length}）`);
    const withCover = items.filter(item => item.cover);
    result.counts.cover = withCover.length;
    if (withCover.length < Math.min(4, items.length)) throw new Error(`有封面的条目不足（${withCover.length}/${items.length}）`);
    const coverProbe = await probeImage(withCover[0].cover, manifest.imageHeaders || {});
    result.counts.coverHttp = `${coverProbe.status} ${coverProbe.type || ''} ${coverProbe.bytes || 0}`.trim();
    if (![200, 206].includes(coverProbe.status) || !/^image\//i.test(coverProbe.type || '')) {
      throw new Error(`封面不可加载：${coverProbe.status} ${coverProbe.type || ''}`);
    }

    const first = items[0];
    const detail = await loaded.call('detail', first.id);
    if (!detail || !detail.title) throw new Error('详情没有标题');
    result.counts.detail = String(detail.title).slice(0, 40);

    const stage = stageOf(source, manifest);
    result.stage = stage;
    if (stage === 'videos') {
      let videos;
      try {
        videos = await loaded.call('videos', first.id);
      } catch (error) {
        const chapterId = detail.singleChapterId || detail.chapters?.[0]?.id;
        if (!chapterId) throw error;
        videos = await loaded.call('videos', first.id, chapterId);
      }
      if (!videos?.length) throw new Error('videos 返回空');
      const media = await probeMedia(videos[0].url, videos[0].headers || {});
      result.counts.play = `${videos.length}源 ${media.status} ${media.type || ''}`.trim();
      if (![200, 206].includes(media.status)) throw new Error(`播放地址不可取：${media.status} ${media.error || ''}`.trim());
    } else if (stage === 'webVideo') {
      const web = await loaded.call('webVideo', first.id, detail.singleChapterId || detail.chapters?.[0]?.id);
      if (!web || !/^https:\/\//i.test(String(web.url || ''))) throw new Error('webVideo 没有有效 URL');
      result.counts.play = String(web.url).slice(0, 48);
    } else if (stage === 'chapter') {
      const chapter = await loaded.call('chapter', first.id, detail.singleChapterId || detail.chapters?.[0]?.id);
      const pages = chapter?.pages || [];
      result.counts.pages = pages.length;
      if (!pages.length) throw new Error('章节图片为 0');
      const page = pages[0];
      if (page.url) {
        const media = await probeMedia(page.url, page.headers || {});
        result.counts.image = `${media.status} ${media.type || ''}`.trim();
        if (![200, 206].includes(media.status)) throw new Error(`章节图不可取：${media.status}`);
      }
    } else if (stage === 'textChapter') {
      const text = await loaded.call('textChapter', first.id, detail.singleChapterId || detail.chapters?.[0]?.id);
      const body = String(text?.text || text?.content || '');
      result.counts.text = body.length;
      if (!body.trim()) throw new Error('textChapter 没有正文');
    } else {
      result.counts.play = '详情型站点（无播放/阅读能力）';
    }

    const keyword = detail.tags?.[0]?.tags?.[0]?.name || String(detail.title).split(/\s+/)[0] || '';
    if (keyword && keyword.length <= 24) {
      try {
        const search = await loaded.call('search', {keyword, page: 1});
        result.counts.search = `${(search.items || []).length} (${keyword})`;
      } catch (error) {
        result.counts.search = `失败：${String(error?.message || error).slice(0, 80)}`;
      }
    }
    result.ok = true;
  } catch (error) {
    result.why = String(error?.message || error).slice(0, 200);
    if (!result.stage) result.stage = 'live';
  }
  return result;
}

const results = [];
let cursor = 0;
async function worker() {
  while (cursor < keys.length) {
    const key = keys[cursor++];
    try {
      let result = await audit(key);
      if (!result.ok) {
        await new Promise(resolve => setTimeout(resolve, 1200));
        result = await audit(key);
      }
      results.push(result);
    } catch (error) {
      results.push({key, ok: false, stage: 'crash', why: String(error?.message || error).slice(0, 180)});
    }
    if (results.length % 5 === 0) console.error(`  …${results.length}/${keys.length}`);
  }
}
await Promise.all(Array.from({length: CONCURRENCY}, worker));

results.sort((a, b) => Number(b.ok) - Number(a.ok) || a.key.localeCompare(b.key));
const pass = results.filter(result => result.ok);
const report = {
  at: new Date().toISOString(),
  total: results.length,
  pass: pass.length,
  results,
};
const output = path.resolve(ROOT, WRITE || 'audit/latest.json');
fs.mkdirSync(path.dirname(output), {recursive: true});
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
if (WRITE_PASS) {
  fs.mkdirSync(path.join(ROOT, 'audit'), {recursive: true});
  fs.writeFileSync(path.join(ROOT, 'audit', 'pass.json'), JSON.stringify({at: report.at, keys: pass.map(result => result.key)}, null, 2) + '\n');
}
console.log(`审计通过 ${pass.length} / ${results.length}`);
for (const result of results.filter(item => !item.ok)) {
  console.log(`  × ${result.key.padEnd(10)} ${result.stage} ${result.why}`);
}
if (!ALLOW_FAIL && pass.length !== results.length) process.exit(1);
