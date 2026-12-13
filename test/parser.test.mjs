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

  const list = `<div class="list-col"><a href="/moehome-1-162877.html" title="测试作品"><img data-src="https://boom.xunge.cyou/hen/a.jpg"></a><span class="label-sub">COS</span></div><a href="/listinfo-1-1.html">下一页</a>`;
  const detail = `<html><head><meta name="keywords" content="标签一,标签二"></head><body><h1 class="book-name">测试作品</h1><div id="intro-block">作品简介</div><a class="reading" href="/moeupup-1-162877.html">开始阅读</a><img data-src="https://boom.xunge.cyou/hen/cover.jpg"></body></html>`;
  const chapter = `<img class="comic_img" data-src="https://comic.xunge.cyou/m1/1.jpg"><img class="comic_img" data-src="https://comic.xunge.cyou/m1/2.jpg">`;
  const ctx = ctxWith([
    {match: '/listinfo-1-0.html', body: list},
    {match: '/moehome-1-162877.html', body: detail},
    {match: '/moeupup-1-162877.html', body: chapter},
  ]);
  const page = await def.feed.call(ctx, 'cos', {page: 1});
  assert.equal(page.items.length, 1);
  assert.equal(page.items[0].id, 'moehome-1-162877');
  assert.equal(page.items[0].cover, 'https://boom.xunge.cyou/hen/a.jpg');
  const data = await def.detail.call(ctx, page.items[0].id);
  assert.equal(data.title, '测试作品');
  assert.equal((data.tags && data.tags[0] ? data.tags[0].tags : []).map(tag => tag.name).join(','), '标签一,标签二');
  const chapterData = await def.chapter.call(ctx, page.items[0].id, '_');
  assert.equal(chapterData.pages.length, 2);
  assert.ok(chapterData.pages.every(row => row.url.startsWith('https://comic.xunge.cyou/')));
});

  const ctx = ctxWith([
  ]);
  const page = await def.feed.call(ctx, 'latest', {page: 1});
  assert.ok(page.items.length > 0);
  assert.equal(page.items[0].id, '6875127676664');
  assert.ok(page.items[0].title.length > 0);
  const detail = await def.detail.call(ctx, page.items[0].id);
  assert.ok(detail.title.length > 0);
  const videos = await def.videos.call(ctx, page.items[0].id);
  assert.ok(videos[0].url.startsWith('https://'));
  assert.equal(videos[0].format, 'hls');
});

test('18J 列表/详情/播放', async () => {
  const def = loadPlugin(path.join(root, 'sites/18j/plugin.js'));
  const detail = `<html><body><h1>测试剧集</h1><meta property="og:image" content="https://18j.tv/a.jpg"><div class="eps-group"><a class="ep" href="/v/38205-1-1/">第1集</a><a class="ep" href="/v/38205-1-2/">第2集</a></div></body></html>`;
  const play = `<script>var player_aaaa={"url":"https://cdn.example.com/a.m3u8","encrypt":0}</script>`;
  const ctx = ctxWith([
    {match: '/label/new/', body: readResearch('18j_dom.html')},
    {match: '/voddetail/38205/', body: detail},
    {match: '/v/38205-1-1/', body: play},
  ]);
  const page = await def.feed.call(ctx, 'new', {});
  assert.ok(page.items.length > 0);
  assert.equal(page.items[0].id, '38205');
  const data = await def.detail.call(ctx, '38205');
  assert.equal(data.title, '测试剧集');
  assert.equal(data.chapters.length, 2);
  const videos = await def.videos.call(ctx, '38205', data.chapters[0].id);
  assert.equal(videos[0].url, 'https://cdn.example.com/a.m3u8');
  assert.equal(videos[0].format, 'hls');
});

test('海角网 列表/详情/图文', async () => {
  const def = loadPlugin(path.join(root, 'sites/hjw01/plugin.js'));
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
  const def = loadPlugin(path.join(root, 'sites/wxts/plugin.js'));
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

  const play = `<script>var player_aaaa={"url":"https://cdn.example.com/hd.m3u8","encrypt":0}</script>`;
  const ctx = ctxWith([
    {match: '/vodtype/guochan.html', body: readResearch('hd_dom.html')},
    {match: '/voddetail14460.html', body: readResearch('hd_detail.html')},
    {match: '/vodplay/14460-1-1.html', body: play},
    {match: '/', body: readResearch('hd_dom.html')},
  ]);
  const page = await def.feed.call(ctx, 'cn', {page: 1});
  assert.ok(page.items.length > 0);
  const data = await def.detail.call(ctx, '14460');
  assert.ok(data.title.length > 0);
  const videos = await def.videos.call(ctx, '14460', data.chapters ? data.chapters[0].id : '_');
  assert.equal(videos[0].url, 'https://cdn.example.com/hd.m3u8');
});

  const video = {shortUUID: 'abc123', uuid: '8f3a2c4e-1b2d-4a5f-9c6e-7d8e9f0a1b2c', name: '测试视频', thumbnailPath: '/static/thumb.jpg', duration: 125, description: '简介', tags: ['标签'], streamingPlaylists: [{playlistUrl: 'https://cdn.example.com/master.m3u8'}]};
  const ctx = ctxWith([
    {match: '/api/v1/videos?', body: JSON.stringify({total: 1, data: [video]})},
    {match: '/api/v1/videos/abc123', body: JSON.stringify(video)},
  ]);
  const page = await def.feed.call(ctx, 'latest', {page: 1});
  assert.equal(page.items.length, 1);
  assert.equal(page.items[0].id, 'abc123');
  const detail = await def.detail.call(ctx, 'abc123');
  assert.equal(detail.title, '测试视频');
  const videos = await def.videos.call(ctx, 'abc123');
  assert.equal(videos[0].format, 'hls');
});

  const home = `<script>loading({"config":{"image":"https://img.example.com"},"archives":{"data":[{"id":102289,"name":"28-2L-2E-2K-23-1D-1J-1J-1G-10-14AK-C33-C2V-ME9-C4I-KH9-T98-C2N-C36-KMT-OIB-C3B-17MI-C6H-C7J-C5P-C68-V90-1051-C37-M97-14EF-TJQ-N04-1VO1-PJE-QTL-C3F-TOV-15R2-TNE-C3A-ME9-C3A-C3E-C3B-816-14AK-C26-C38-C5S-C7D-13ET-15N2-MU6-TQ0","src":"/20261106/a.jpg"}]}});</script>`;
  const ctx = ctxWith([
    {match: '/type/1.html', body: home},
  ]);
  const page = await def.feed.call(ctx, 'cn', {page: 1});
  assert.equal(page.items.length, 1);
  assert.equal(page.items[0].cover, 'https://img.example.com/20261106/a.jpg');
  assert.ok(page.items[0].title.length > 5);
  const data = await def.detail.call(ctx, '102289');
  assert.ok(data.title.length > 5);
  const videos = await def.videos.call(ctx, '102289');
  assert.ok(videos[0].url.startsWith('https://'));
  assert.equal(videos[0].format, 'hls');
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
