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
  const data = await def.detail.call(ctx, '255513');
  assert.equal(data.title, '测试剧集');
  assert.equal(data.chapters.length, 2);
  const videos = await def.videos.call(ctx, '255513', data.chapters[0].id);
  assert.equal(videos[0].url, 'https://cdn.example.com/a.m3u8');
  assert.equal(videos[0].format, 'hls');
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

  const alternate = '<script src="/js/loading.min.js"></script><style>html,body{height:100%}</style>' +
    home.replace('loading({', 'window.loading = {').replace('});</script>', '};</script>');
  const altCtx = ctxWith([{match: '/type/1.html', body: alternate}]);
  const altPage = await def.feed.call(altCtx, 'cn', {page: 1});
  assert.equal(altPage.items.length, 1);
  assert.equal(altPage.items[0].id, '102289');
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
