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
    },
    error(code, message) {
      const error = new Error(message || code);
      error.code = code;
      return error;
    },
  };
  const sandbox = {Park, atob, btoa, decodeURIComponent, encodeURIComponent, URL, console};
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(file, 'utf8'), sandbox, {filename: file});
  assert.ok(def, '插件未注册：' + file);
  return def;
}

function ctxWith(routes) {
  const store = new Map();
  const pick = async url => {
    const value = String(url);
    const hit = routes.find(route => route.match && value.includes(route.match));
    if (!hit) throw Object.assign(new Error('未配置测试响应：' + value), {code: 'NOT_FOUND'});
    return typeof hit.body === 'function' ? hit.body(value) : hit.body;
  };
  return {
    store: {
      get(key, fallback) { return store.has(key) ? store.get(key) : fallback; },
      set(key, value) { store.set(key, value); },
    },
    http: {
      text: pick,
      async json(url) { return JSON.parse(await pick(url)); },
    },
  };
}

function readResearch(name) {
  return fs.readFileSync(path.join(research, name), 'utf8');
}

const tests = [];
function test(name, fn) { tests.push({name, fn}); }

test('18J 列表/详情/播放', async () => {
  const def = loadPlugin(path.join(root, 'sources/18j.js'));
  const list = '<main class="video-grid"><article class="video-card"><a href="/zzz/index.php/vod/detail/id/255513.html"><figure><img src="https://pp2.xbp261111.top/a.jpg" alt="测试剧集"></figure><cite>测试剧集</cite></a></article></main>';
  const detail = '<html><body><div class="detail-card"><figure class="detail-poster"><img src="https://pp2.xbp261111.top/a.jpg" alt="测试剧集"></figure><div class="detail-copy"><h1>测试剧集</h1><p class="detail-desc">简介</p></div></div><div class="play-line"><h3>xingba</h3><div class="play-episodes"><a href="/zzz/index.php/vod/play/id/255513/sid/1/nid/1.html">HD</a><a href="/zzz/index.php/vod/play/id/255513/sid/1/nid/2.html">HD2</a></div></div></body></html>';
  const play = '<script>var player_aaaa={"url":"https://cdn.example.com/a.m3u8","encrypt":0}</script>';
  const ctx = ctxWith([
    {match: '/vod/play/id/255513/sid/1/nid/1.html', body: play},
    {match: '/vod/detail/id/255513.html', body: detail},
    {match: '/vod/type/id/190.html', body: list},
  ]);
  const page = await def.feed.call(ctx, 'new', {});
  assert.ok(page.items.length > 0);
  assert.equal(page.items[0].id, '255513');
  assert.equal(page.items[0].cover, 'https://pp2.xbp261111.top/a.jpg');
  assert.equal(page.items[0].coverAspect, 16 / 9);
  const data = await def.detail.call(ctx, '255513');
  assert.equal(data.title, '测试剧集');
  assert.equal(data.coverAspect, 16 / 9);
  assert.equal(data.chapters.length, 2);
  const videos = await def.videos.call(ctx, '255513', data.chapters[0].id);
  assert.equal(videos[0].url, 'https://cdn.example.com/a.m3u8');
  assert.equal(videos[0].format, 'hls');
});

test('AVBEBE 封面比例跟随真实图片尺寸', async () => {
  const def = loadPlugin(path.join(root, 'sources/avbebe.js'));
  const list = '<main><article class="jeg_post"><div class="jeg_thumb"><a href="https://avbebe.org/archives/370783"><img class="wp-post-image" width="350" height="250" src="https://avbebe.com/wp-content/uploads/2026/12/cover-350x250.webp"></a></div><h3 class="jeg_post_title"><a href="https://avbebe.org/archives/370783">测试封面</a></h3></article></main>';
  const detail = '<html><head><meta property="og:image" content="https://avbebe.com/wp-content/uploads/2026/12/cover.webp"><meta property="og:image:width" content="566"><meta property="og:image:height" content="800"></head><body><h1 class="jeg_post_title">测试封面</h1></body></html>';
  const ctx = ctxWith([
    {match: '/archives/370783', body: detail},
    {match: '/archives/category/new', body: list},
  ]);
  ctx.fetch = (path, params) => def.fetch.call(ctx, path, params);
  const page = await def.feed.call(ctx, 'new', {});
  assert.equal(page.items[0].coverAspect, 350 / 250);
  const data = await def.detail.call(ctx, '370783');
  assert.equal(data.coverAspect, 566 / 800);
});

test('海角网 列表/详情/图文', async () => {
  const def = loadPlugin(path.join(root, 'sources/hjw01.js'));
  const ctx = ctxWith([
    {match: '/archives/137440/', body: readResearch('hjw_detail.html')},
    {match: '/category/hjyc/', body: readResearch('hjw01_dom.html')},
    {match: '/', body: readResearch('hjw01_dom.html')},
  ]);
  const page = await def.feed.call(ctx, 'latest', {page: 1});
  assert.ok(page.items.length > 0);
  const data = await def.detail.call(ctx, '137440');
  assert.ok(data.title.length > 0);
  assert.ok(data.content.some(block => block.type === 'image'));
  const chapter = await def.chapter.call(ctx, '137440', '_');
  assert.ok(chapter.pages.length > 0);
});

test('无限臀山 列表/详情/播放', async () => {
  const def = loadPlugin(path.join(root, 'sources/wxts.js'));
  const ctx = ctxWith([
    {match: '/index.php/vod/play/id/643994/sid/1/nid/1.html', body: readResearch('wxts_play_dec.html')},
    {match: '/index.php/vod/type/id/3.html', body: readResearch('wxts_dom.html')},
    {match: '/', body: readResearch('wxts_dom.html')},
  ]);
  const page = await def.feed.call(ctx, 'cn', {page: 1});
  assert.ok(page.items.length > 0);
  assert.equal(page.items[0].id, '643994-1-1');
  const data = await def.detail.call(ctx, page.items[0].id);
  assert.ok(data.title.length > 0);
  const videos = await def.videos.call(ctx, page.items[0].id);
  assert.ok(videos[0].url.startsWith('https://'));
});




let failed = 0;
for (const {name, fn} of tests) {
  try {
    await fn();
    console.log('PASS', name);
  } catch (error) {
    failed++;
    console.log('FAIL', name, '-', error && error.message);
  }
}
if (failed) {
  console.log(`\n${failed}/${tests.length} 项失败`);
  process.exit(1);
}
console.log(`\n${tests.length}/${tests.length} 项通过`);
