import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {DOMParser} from 'linkedom';

const here = path.dirname(new URL(import.meta.url).pathname);
const root = path.resolve(here, '..');
const research = path.join(here, 'fixtures', 'research');

function loadPlugin(file) {
  let def = null;
  const Park = {
    register(value) { def = value; },
    html: {
      parse(html) { return new DOMParser().parseFromString(String(html || ''), 'text/html'); },
      text(node) { return node ? String(node.textContent || '') : ''; },
      unescape(value) { return String(value || '').replace(/&amp;/g, '&').replace(/&#038;/g, '&'); },
    },
    error(code, message, extra) {
      const error = new Error(message || code);
      error.code = code;
      if (extra) Object.assign(error, extra);
      return error;
    },
  };
  const sandbox = {Park, atob, btoa, decodeURIComponent, encodeURIComponent, URL, console};
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(file, 'utf8'), sandbox, {filename: file});
  assert.ok(def, '插件未注册：' + file);
  return def;
}

function same(value) { return JSON.stringify(value); }

function ctxWith(routes) {
  const store = new Map();
  const seen = [];
  const pick = async (url, options = {}) => {
    const value = String(url);
    seen.push({url: value, options});
    const hit = routes.find(route => route.match && value.includes(route.match));
    if (!hit) throw Object.assign(new Error('未配置测试响应：' + value), {code: 'NOT_FOUND'});
    return typeof hit.body === 'function' ? hit.body(value, options) : hit.body;
  };
  return {
    seen,
    store: {
      get(key, fallback) { return store.has(key) ? store.get(key) : fallback; },
      set(key, value) { store.set(key, value); },
    },
    http: {
      text: pick,
      async json(url, options) { return JSON.parse(await pick(url, options)); },
    },
  };
}

function readResearch(name) {
  return fs.readFileSync(path.join(research, name), 'utf8');
}

const tests = [];
function test(name, fn) { tests.push({name, fn}); }

test('索引：站点名、版本、软件域和地址完整', async () => {
  const index = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8'));
  const expected = {
    yeshe: ['夜社', '成人视频'], asmrone: ['ASMR.ONE', '音声'], avbebe: ['AVBEBE', 'JAV'],
  };
  assert.equal(index.sources.length, 13);
  for (const source of index.sources) {
    assert.deepEqual([source.name, source.appDomain], expected[source.key], source.key);
    assert.match(source.url, new RegExp(`/sites/${source.key}/plugin\\.js$`));
    assert.match(source.sha256, /^[a-f0-9]{64}$/);
  }
  assert.ok(!JSON.stringify(index).includes('18J。电视'));
  assert.ok(!JSON.stringify(index).includes('"ASMR"'));
});

  assert.equal(same(def.feeds.map(feed => feed.label)), same(['COS', '套图', '里番', '3D', '同人', 'CG', '本本', '漫画']));
  assert.equal(def.defaultFeed, 'cos');
  assert.equal(def.version, '0.2.0');
  const requested = [];
  const ctx = ctxWith([{match: '/listinfo-', body: '<div class="list-col"><a href="/moehome-4-1.html" title="x"><img data-src="https://a.xunge.cyou/a.jpg"></a></div>'}]);
  ctx.http.text = async (url) => { requested.push(url); return '<div class="list-col"><a href="/moehome-4-1.html" title="x"><img data-src="https://a.xunge.cyou/a.jpg"></a></div>'; };
  for (const feed of def.feeds) await def.feed.call(ctx, feed.key, {page: 1});
  assert.equal(same(requested.map(url => /listinfo-(\d+)-/.exec(url)[1])), same(['1', '4', '19', '20', '21', '2', '3', '12']));
});

test('AVBEBE：主域、Referer、自签名 CDN 过滤', async () => {
  const def = loadPlugin(path.join(root, 'sites/avbebe/plugin.js'));
  assert.equal(def.homepage, 'https://avbebe.org');
  assert.equal(same(def.domains), same(['avbebe.org', 'avbebe.com']));
  assert.equal(def.version, '0.1.0');
  const detail = `<html><body><h1 class="jeg_post_title">测试</h1><div data-item='{"title":"正片","sources":[{"src":"https://t33.cdn2020.com/bad.m3u8"},{"src":"https://52cute.com/acg/watch/42452/video.m3u8"}]}'></div></body></html>`;
  const ctx = Object.assign(ctxWith([{match: '/archives/42452', body: detail}]), def);
  const videos = await def.videos.call(ctx, '42452');
  assert.equal(videos[0].url, 'https://52cute.com/acg/watch/42452/video.m3u8');
  assert.equal(videos[0].headers.Referer, 'https://avbebe.org');
});

test('樱花动漫：cover_image 映射到列表与详情', async () => {
  const def = loadPlugin(path.join(root, 'sites/yhdm/plugin.js'));
  const fixture = fs.readFileSync(path.join(here, 'fixtures/yhdm-list.json'), 'utf8');
  const detailFixture = fs.readFileSync(path.join(here, 'fixtures/yhdm-detail.json'), 'utf8');
  const ctx = ctxWith([
    {match: '/api/v1/content/list', body: fixture},
    {match: '/api/v1/content/detail', body: detailFixture},
  ]);
  const bound = Object.assign(ctx, def);
  const page = await def.feed.call(bound, 'latest', {page: 1});
  assert.ok(page.items[0].cover.endsWith('.bnc'));
  const detail = await def.detail.call(bound, page.items[0].id);
  assert.ok(detail.cover.endsWith('.bnc'));
});

test('海角网：侧栏九分类、文字字段、视频块', async () => {
  const def = loadPlugin(path.join(root, 'sites/hjw01/plugin.js'));
  assert.equal(same(def.feeds.map(feed => feed.label)), same(['海角首页', '海角热门', '今日更新', '海角原创', '海角乱伦', '热门吃瓜', '网黄精品', 'AI短剧', '绿帽淫妻']));
  assert.equal(def.defaultFeed, 'home');
  assert.equal(def.version, '0.2.0');
  const detail = `<html><body><h1 class="novel-title">测试帖子</h1><div class="text text-content"><p>第一段</p><p>第二段</p><video src="https://cdn.example.com/a.m3u8"></video></div></body></html>`;
  const ctx = ctxWith([
    {match: '/archives/123/', body: detail},
  ]);
  const data = await def.detail.call(ctx, '123');
  const textBlocks = data.content.filter(block => block.type === 'text');
  assert.equal(same(textBlocks.map(block => block.text)), same(['第一段', '第二段']));
  assert.ok(textBlocks.every(block => block.value === undefined));
  const video = data.content.find(block => block.type === 'video');
  assert.ok(video && video.id);
  const videos = await def.videos.call(ctx, '123', video.id);
  assert.equal(videos[0].url, 'https://cdn.example.com/a.m3u8');
});

  assert.equal(def.version, '0.2.1');
  const play = `<script>window.MacPlayerConfig = {"url":"https:\\/\\/cdn.example.com\\/hd.m3u8","encrypt":0};</script>`;
  const ctx = ctxWith([
    {match: '/vodplay/14460-1-1.html', body: play},
  ]);
  const videos = await def.videos.call(ctx, '14460', '14460-1-1');
  assert.equal(videos[0].url, 'https://cdn.example.com/hd.m3u8');
  assert.equal(videos[0].format, 'hls');
});

  assert.equal(def.version, '0.2.0');
  assert.equal(def.media.mode, 'browser');
  const labels = def.feeds.map(feed => feed.label);
  for (const label of ['最新', '成人影片', '热门趋势', '全部自拍', '有码AV', '无码AV', '麻豆传媒']) assert.ok(labels.includes(label), label);
});

  assert.equal(def.version, '0.2.0');
  assert.equal(def.media.mode, 'browser');
  assert.ok(def.feeds.some(feed => feed.key === 'music' && feed.label === '音乐'));
  const urls = [];
  const ctx = ctxWith([{match: '/api/v1/videos?', body: JSON.stringify({total: 0, data: []})}]);
  const old = ctx.http.json;
  ctx.http.json = async (url, options) => { urls.push(url); return await old(url, options); };
  await def.feed.call(ctx, 'music', {page: 1});
  assert.match(urls[0], /category=1/);
});

  assert.equal(def.version, '0.2.0');
  assert.equal(def.defaultFeed, 'home');
  assert.equal(same(def.feeds.map(feed => feed.label)), same(['网站首页', '国产视频', '美女正妹', '传媒映画', '国产探花', '日本精选', '中文字幕', '欧美精选', '自拍偷拍', '强制中出', '吃瓜黑料', '明星换脸', '人气女优', '剧情解说', '美女直播', '伦理电影', '动漫番剧', '尤爱视频', '女神视频', '红颜视频', '尤物视频']));
});

test('ASMR.ONE：语言/媒体形态字段齐全', async () => {
  const def = loadPlugin(path.join(root, 'sites/asmrone/plugin.js'));
  assert.equal(def.version, '0.0.4');
  const works = [
    {id: 1, source_id: 'RJ00000001', title: '中文配音 作品', tags: [{name: '中文配音'}], has_subtitle: false},
    {id: 2, source_id: 'RJ00000002', title: '字幕作品', tags: [], has_subtitle: true},
    {id: 3, source_id: 'RJ00000003', title: '视频版 作品', tags: [{name: '视频版'}], has_video: true},
    {id: 4, source_id: 'RJ00000004', title: 'English original', tags: []},
    {id: 5, source_id: 'RJ00000005', title: '音画混合 作品', tags: [{name: '音画混合'}], has_video: true, has_audio: true},
  ];
  let requested = '';
  const ctx = ctxWith([{match: '/api/works', body: JSON.stringify({works, pagination: {currentPage: 1, pageSize: 20, totalCount: 3}})}]);
  const old = ctx.http.json;
  ctx.http.json = async (url, options) => { requested = url; return await old(url, options); };
  const page = await def.feed.call(Object.assign(ctx, def), 'latest', {page: 1});
  assert.equal(page.items.length, 5);
  assert.equal(page.items[0].voiceLanguageStatus, 'chineseSpoken');
  assert.equal(page.items[1].voiceLanguageStatus, 'chineseSubtitled');
  assert.equal(page.items[2].voiceMediaForm, 'videoOnly');
  assert.equal(page.items[3].voiceLanguageStatus, 'foreignOriginal');
  assert.equal(page.items[4].voiceMediaForm, 'mixed');
  assert.ok(page.items.every(item => item.voiceLanguageStatus && item.voiceMediaForm));
  for (const [field, value] of [['voiceLanguageStatus','chineseSpoken'],['voiceLanguageStatus','chineseSubtitled'],['voiceLanguageStatus','foreignOriginal'],['voiceMediaForm','audioOnly'],['voiceMediaForm','videoOnly'],['voiceMediaForm','mixed']]) {
    assert.ok(page.items.some(item => item[field] === value), `${field}=${value} 应至少命中一条`);
  }
});

let failed = 0;
for (const {name, fn} of tests) {
  try {
    await fn();
    console.log('PASS', name);
  } catch (error) {
    failed++;
    console.log('FAIL', name, '-', error && error.message);
    if (error && error.stack) console.log(error.stack.split('\n').slice(0, 4).join('\n'));
  }
}
if (failed) {
  console.log(`\n${failed}/${tests.length} 项失败`);
  process.exit(1);
}
console.log(`\n${tests.length}/${tests.length} 项通过`);
