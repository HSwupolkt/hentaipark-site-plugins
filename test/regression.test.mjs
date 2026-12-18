import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {DOMParser} from 'linkedom';

const here = path.dirname(new URL(import.meta.url).pathname);
const root = path.resolve(here, '..');
const research = path.join(here, 'fixtures', 'research');

function loadPlugin(file, options = {}) {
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
  const sandbox = {Park, btoa, decodeURIComponent, encodeURIComponent, URL, console, setTimeout, clearTimeout};
  if (!options.noAtob) sandbox.atob = atob;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(file, 'utf8'), sandbox, {filename: file});
  assert.ok(def, '插件未注册：' + file);
  return def;
}

function ctxWith(routes, config = {mirror: 'auto'}) {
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
    config,
    store: {
      get(key, fallback) { return store.has(key) ? store.get(key) : fallback; },
      set(key, value) { store.set(key, value); },
    },
    http: {
      text: pick,
      async json(url, options) { return JSON.parse(await pick(url, options)); },
      async request(options = {}) {
        const body = await pick(options.url, options);
        return {status: 200, body, url: options.url, ok: true};
      },
    },
  };
}

function readResearch(name) {
  return fs.readFileSync(path.join(research, name), 'utf8');
}

const tests = [];
function test(name, fn) { tests.push({name, fn}); }

test('索引：7 个站点、名称与软件域完整', async () => {
  const index = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8'));
  const expected = {
    yeshe: ['夜社', '成人视频'], asmrone: ['ASMR.ONE', '音声'], avbebe: ['AVBEBE', 'JAV'],
    yhdm: ['樱花动漫', '里番'], '1anime': ['第一动漫', '里番'],
    '18j': ['18J.TV', '成人视频'], wxts: ['无限臀山', '成人视频'],
  };
  assert.equal(index.sources.length, 7);
  for (const source of index.sources) {
    assert.deepEqual([source.name, source.appDomain], expected[source.key], source.key);
    assert.match(source.url, new RegExp(`/sources/${source.key}\\.js$`));
    assert.match(source.sha256, /^[a-f0-9]{64}$/);
  }
  assert.ok(!JSON.stringify(index).includes('18J。电视'));
  assert.ok(!JSON.stringify(index).includes('"ASMR"'));
});

test('AVBEBE：三处来源与自签名 CDN 过滤', async () => {
  const def = loadPlugin(path.join(root, 'sources/avbebe.js'));
  assert.equal(def.homepage, 'https://avbebe.org');
  assert.equal(same(def.domains), same(['avbebe.org', 'avbebe.com']));
  assert.equal(def.version, '0.1.13');
  assert.equal(def.media.mode, 'native');
  assert.equal(def.media.domains, undefined);
  const detail = `<html><body><h1 class="jeg_post_title">测试</h1><div data-item='{"title":"正片","sources":[{"src":"https://t33.cdn2020.com/bad.m3u8"},{"src":"https://52cute.com/acg/watch/42452/video.m3u8"}]}'></div></body></html>`;
  const ctx = Object.assign(ctxWith([{match: '/archives/42452', body: detail}]), def);
  const videos = await def.videos.call(ctx, '42452');
  assert.equal(videos[0].url, 'https://52cute.com/acg/watch/42452/video.m3u8');
  assert.equal(videos[0].headers.Referer, 'https://avbebe.org');
});

test('AVBEBE：iframe 播放页解析出直链，不走旧 WebView', async () => {
  const def = loadPlugin(path.join(root, 'sources/avbebe.js'));
  const detail = `<html><body><h1 class="jeg_post_title">测试</h1><iframe src="https://player.example.com/e/1"></iframe></body></html>`;
  const player = `<html><script>sources:[{src:"https://cdn.example.com/a.m3u8"}]</script></html>`;
  const ctx = Object.assign(ctxWith([
    {match: '/archives/777', body: detail},
    {match: 'player.example.com/e/1', body: player},
  ]), def);
  const videos = await def.videos.call(ctx, '777');
  assert.equal(videos[0].url, 'https://cdn.example.com/a.m3u8');
  assert.equal(videos[0].format, 'hls');
});

test('樱花动漫：cover_image 映射到列表与详情，封面走原生加载', async () => {
  const def = loadPlugin(path.join(root, 'sources/yhdm.js'));
  assert.equal(def.version, '0.2.9');
  assert.match(def.imageHeaders.Referer, /^https:\/\//);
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

test('樱花动漫：playback-playlist 清单端点必须声明 hls，避免直连被当成源错误', async () => {
  const def = loadPlugin(path.join(root, 'sources/yhdm.js'));
  const detailFixture = fs.readFileSync(path.join(here, 'fixtures/yhdm-detail.json'), 'utf8');
  const body = JSON.stringify({
    code: 0,
    data: {access: 1, playback_sources: [
      {codec: 2, url: '/api/v1/content/playback-playlist?ticket=hevc'},
      {codec: 1, url: '/api/v1/content/playback-playlist?ticket=avc'},
    ]},
  });
  const ctx = ctxWith([
    {match: '/api/v1/content/detail', body: detailFixture},
    {match: '/api/v1/content/episodes', body: JSON.stringify({code: 0, data: {list: [{detail_id: 'd1', name: '正片'}]}})},
    {match: '/api/v1/content/body', body},
  ]);
  const bound = Object.assign(ctx, def);
  const detail = await def.detail.call(bound, JSON.parse(detailFixture).data.id);
  const videos = await def.videos.call(bound, detail.id);
  assert.match(videos[0].url, /playback-playlist\?ticket=avc/);
  assert.equal(videos[0].format, 'hls');
  assert.equal(videos[0].headers['User-Agent'], undefined);

  // 主清单要继续解析成媒体清单，否则播放端仍会报“不支持的媒体格式”。
  const master = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=900000,RESOLUTION=1280x720\nmedia/index.m3u8\n';
  const resolvedCtx = ctxWith([
    {match: '/api/v1/content/detail', body: detailFixture},
    {match: '/api/v1/content/episodes', body: JSON.stringify({code: 0, data: {list: [{detail_id: 'd1', name: '正片'}]}})},
    {match: '/api/v1/content/body', body},
    {match: 'playback-playlist', body: master},
  ]);
  const resolved = await def.videos.call(Object.assign(resolvedCtx, def), detail.id);
  assert.equal(resolved[0].url, 'https://yhdmanime.com/api/v1/content/media/index.m3u8');
  assert.equal(resolved[0].format, 'hls');
});

test('播放源请求头：只保留 referer，不能带 User-Agent', async () => {
  const j18 = loadPlugin(path.join(root, 'sources/18j.js'));
  const play = '<script>var player_aaaa={"url":"https:\\/\\/cdn.example.com\\/a.m3u8","encrypt":0}</script>';
  const jctx = ctxWith([{match: '/vod/play/id/255513/sid/1/nid/1.html', body: play}]);
  const jv = await j18.videos.call(jctx, '255513', '255513-1-1');
  assert.deepEqual(Object.keys(jv[0].headers), ['Referer']);

  const wxts = loadPlugin(path.join(root, 'sources/wxts.js'));
  const whtml = readResearch('wxts_play_dec.html');
  const wctx = ctxWith([{match: '/play/id/643994/sid/1/nid/1.html', body: whtml}]);
  const wv = await wxts.videos.call(wctx, '643994-1-1');
  assert.deepEqual(Object.keys(wv[0].headers), ['Referer']);

  const avbebe = loadPlugin(path.join(root, 'sources/avbebe.js'));
  const detail = `<html><body><h1 class="jeg_post_title">测试</h1><div data-item='{"title":"正片","sources":[{"src":"https://52cute.com/acg/watch/1/video.m3u8"}]}'></div></body></html>`;
  const actx = Object.assign(ctxWith([{match: '/archives/1', body: detail}]), avbebe);
  const av = await avbebe.videos.call(actx, '1');
  assert.deepEqual(Object.keys(av[0].headers), ['Referer']);
});

test('HTTP 403/410：不再把原始状态码裸抛给界面', async () => {
  const def = loadPlugin(path.join(root, 'sources/18j.js'));
  const failing = status => {
    const ctx = ctxWith([]);
    ctx.http.text = async () => {
      const error = new Error('HTTP ' + status);
      error.code = 'HTTP';
      error.status = status;
      throw error;
    };
    return ctx;
  };
  await assert.rejects(def.feed.call(failing(403), 'new', {page: 1}), error => {
    assert.equal(error.code, 'CLOUDFLARE');
    assert.equal(error.url, 'https://xn--b8-7t8d.18j.lat/zzz/');
    return true;
  });
  await assert.rejects(def.feed.call(failing(410), 'new', {page: 1}), error => {
    assert.equal(error.code, 'NETWORK');
    assert.match(error.message, /分类页/);
    return true;
  });
  await assert.rejects(def.detail.call(failing(410), '255513'), error => {
    assert.equal(error.code, 'NOT_FOUND');
    return true;
  });
});

test('封面 URL：跳过 data/loading 占位并选真实懒加载地址', async () => {
  const def = loadPlugin(path.join(root, 'sources/18j.js'));
  const html = '<main class="video-grid"><article class="video-card"><a href="/zzz/index.php/vod/detail/id/777.html" title="测试封面">'
    + '<img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==">'
    + '<img src="https://xn--b8-7t8d.18j.lat/zzz/template/loading.gif">'
    + '<img data-src="//pp2.xbp261111.top/cover/777.jpg">'
    + '</a></article></main>';
  const ctx = ctxWith([{match: '/vod/type/id/190.html', body: html}]);
  const page = await def.feed.call(ctx, 'new', {page: 1});
  assert.equal(page.items[0].cover, 'https://pp2.xbp261111.top/cover/777.jpg');
});

test('封面：全部原生加载，使用稳定站点 Referer 并跳过占位图', async () => {
  const readDef = key => loadPlugin(path.join(root, 'sources', key + '.js'));
  const one = readDef('1anime');
  assert.equal(one.imageNetwork, undefined);
  assert.match(one.imageHeaders.Referer, /^https:\/\//);
  assert.deepEqual(Object.keys(one.imageHeaders).sort(), ['Referer', 'User-Agent'].sort());
  const yeshe = readDef('yeshe');
  assert.match(yeshe.imageHeaders.Referer, /^https:\/\//);
  assert.equal(yeshe.imageNetwork, undefined);
  assert.deepEqual(Object.keys(yeshe.imageHeaders).sort(), ['Referer', 'User-Agent'].sort());
  const j18 = readDef('18j');
  assert.equal(j18.imageNetwork, undefined);
  assert.match(j18.imageHeaders.Referer, /^https:\/\//);
  const wxts = readDef('wxts');
  assert.equal(wxts.imageNetwork, undefined);
  assert.equal(wxts.imageHeaders.Referer, undefined);
  const avbebe = readDef('avbebe');
  assert.equal(avbebe.imageNetwork, undefined);
  assert.deepEqual(Object.keys(avbebe.imageHeaders), ['User-Agent'], 'AVBEBE 图床不能带 .org Referer');
  for (const key of ['yeshe', 'asmrone', 'yhdm', '1anime', '18j']) {
    const def = readDef(key);
    assert.equal(def.imageNetwork, undefined, key + ' 不应保留浏览器封面回退');
    assert.deepEqual(Object.keys(def.imageHeaders).sort(), ['Referer', 'User-Agent'].sort(), key + ' 图片请求头只保留 Referer/UA');
    assert.match(def.imageHeaders.Referer, /^https:\/\//, key + ' Referer 必须是 HTTPS');
  }
  assert.deepEqual(Object.keys(readDef('wxts').imageHeaders), ['User-Agent']);
});

test('播放：不声明网页回退，播放框只放视频', async () => {
  const keys = ['yeshe', 'asmrone', 'avbebe', 'yhdm', '1anime', '18j', 'wxts'];
  for (const key of keys) {
    const def = loadPlugin(path.join(root, 'sources', key + '.js'));
    assert.equal(def.webVideo, undefined, key + ' 不应声明 webVideo');
  }
});





test('18J.TV：真实列表、嵌套 player_aaaa 与原生 HLS', async () => {
  const def = loadPlugin(path.join(root, 'sources/18j.js'));
  assert.equal(def.version, '0.2.15');
  assert.equal(def.media.mode, 'native');
  const list = readResearch('18j_dom.html');
  const listCtx = ctxWith([{match: '/vod/type/id/190.html', body: list}]);
  const page = await def.feed.call(listCtx, 'new', {page: 1});
  assert.ok(page.items.length > 10);
  assert.equal(page.items[0].mediaKind, 'video');
  assert.ok(page.items[0].cover.startsWith('https://pp2.xbp261111.top/'));
  const catCtx = ctxWith([{match: '/vod/type/id/152.html', body: list}]);
  const cat = await def.feed.call(catCtx, 'cn', {page: 1});
  assert.ok(cat.items.length > 10);
  assert.equal(catCtx.seen[0].url, 'https://xn--b8-7t8d.18j.lat/zzz/index.php/vod/type/id/152.html');
  const play = '<html><div class="detail-copy"><h1>测试</h1></div><script>var player_aaaa={"url":"https:\\/\\/cdn.example.com\\/a.m3u8","encrypt":0,"vod_data":{"vod_name":"测试"}};</script></html>';
  const ctx = ctxWith([
    {match: '/vod/play/id/255513/sid/1/nid/1.html', body: play},
    {match: '/vod/detail/id/255513.html', body: play},
  ]);
  const detail = await def.detail.call(ctx, '255513');
  assert.equal(detail.title, '测试');
  const videos = await def.videos.call(ctx, '255513', '255513-1-1');
  assert.equal(videos[0].format, 'hls');
  assert.equal(videos[0].headers.Referer, 'https://xn--b8-7t8d.18j.lat/zzz/');
});

test('主清单：自动解析为媒体清单，避免“HLS 使用了不支持的媒体格式”', async () => {
  const master = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=2281000,RESOLUTION=1920x1080,CODECS="hev1.1.6.L120"\nhls/hevc.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=3120000,RESOLUTION=1280x720,CODECS="avc1.640020,mp4a.40.2"\nhls/avc.m3u8\n';
  const j18 = loadPlugin(path.join(root, 'sources/18j.js'));
  const play = '<script>var player_aaaa={"url":"https:\\/\\/2608.xbv2608.com\\/20261212\\/V8s75s0I\\/index.m3u8","encrypt":0}</script>';
  const jctx = ctxWith([
    {match: '/vod/play/id/255513/sid/1/nid/1.html', body: play},
    {match: 'index.m3u8', body: master},
  ]);
  const jv = await j18.videos.call(jctx, '255513', '255513-1-1');
  assert.equal(jv[0].url, 'https://2608.xbv2608.com/20261212/V8s75s0I/hls/avc.m3u8');
  assert.equal(jv[0].format, 'hls');
  assert.deepEqual(Object.keys(jv[0].headers), ['Referer']);

  const wxts = loadPlugin(path.join(root, 'sources/wxts.js'));
  const whtml = readResearch('wxts_play_dec.html');
  const wctx = ctxWith([
    {match: '/play/id/643994/sid/1/nid/1.html', body: whtml},
    {match: 'index.m3u8', body: '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1000000\n1080/index.m3u8\n'},
  ]);
  const wv = await wxts.videos.call(wctx, '643994-1-1');
  assert.match(wv[0].url, /\/1080\/index\.m3u8$/);
  assert.equal(wv[0].format, 'hls');
});

test('无限臀山：真实播放页解包、第三方 CDN 原生播放', async () => {
  const def = loadPlugin(path.join(root, 'sources/wxts.js'));
  assert.equal(def.version, '0.2.16');
  assert.equal(def.media.mode, 'native');
  assert.equal(def.media.domains, undefined);
  const html = readResearch('wxts_play_dec.html');
  const ctx = ctxWith([{match: '/play/id/643994/sid/1/nid/1.html', body: html}]);
  const detail = await def.detail.call(ctx, '643994-1-1');
  assert.ok(detail.title.includes('抖音'));
  assert.ok(detail.cover.startsWith('https://'));
  const videos = await def.videos.call(ctx, '643994-1-1');
  assert.ok(videos[0].url.startsWith('https://'));
  assert.equal(videos[0].format, 'hls');
});

test('18J.TV：贴片广告块整块剔除，只把正片清单内联给播放器', async () => {
  const def = loadPlugin(path.join(root, 'sources/18j.js'));
  assert.equal(def.version, '0.2.15');
  const master = '#EXTM3U\n#EXT-X-STREAM-INF:PROGRAM-ID=1,BANDWIDTH=2281000,RESOLUTION=1920x1080\n/20261212/V8s75s0I/hls/index.m3u8\n';
  const media = [
    '#EXTM3U',
    '#EXT-X-VERSION:3',
    '#EXT-X-TARGETDURATION:10',
    '#EXT-X-PLAYLIST-TYPE:VOD',
    '#EXT-X-MEDIA-SEQUENCE:0',
    '#EXT-X-KEY:METHOD=NONE',
    '#EXTINF:3,',
    '/20261009/RCP0FQBQ/9622kb/hls/a1.ts',
    '#EXTINF:3,',
    '/20261009/RCP0FQBQ/9622kb/hls/a2.ts',
    '#EXT-X-DISCONTINUITY',
    '#EXTINF:10.417,',
    '/20261212/V8s75s0I/hls/b1.ts',
    '#EXTINF:10.417,',
    '/20261212/V8s75s0I/hls/b2.ts',
    '#EXTINF:1.292,',
    '/20261212/V8s75s0I/hls/b3.ts',
    '#EXT-X-ENDLIST',
    '',
  ].join('\n');
  const play = '<script>var player_aaaa={"url":"https:\\/\\/2608.xbv2608.com\\/20261212\\/V8s75s0I\\/index.m3u8","encrypt":0}</script>';
  const ctx = ctxWith([
    {match: '/vod/play/id/255513/sid/1/nid/1.html', body: play},
    {match: 'V8s75s0I/hls/index.m3u8', body: media},
    {match: 'V8s75s0I/index.m3u8', body: master},
  ]);
  const list = await def.videos.call(ctx, '255513', '255513-1-1');
  assert.equal(list[0].url, 'https://2608.xbv2608.com/20261212/V8s75s0I/hls/index.m3u8');
  assert.equal(list[0].format, 'hls');
  assert.ok(list[0].hls, '需要内联清单');
  const manifest = list[0].hls.manifest;
  assert.equal(Object.keys(list[0].hls.keys).length, 0);
  assert.ok(!manifest.includes('RCP0FQBQ'), '广告分片不应留在播放清单里，否则播放到广告结束就会失败');
  assert.ok(!manifest.includes('#EXT-X-DISCONTINUITY'), '去掉播放器拒绝的不连续标记');
  assert.ok(manifest.includes('#EXT-X-TARGETDURATION:10'), '全局标签必须保留');
  assert.ok(manifest.includes('https://2608.xbv2608.com/20261212/V8s75s0I/hls/b1.ts'), '分片换成绝对地址');
  assert.ok(manifest.includes('https://2608.xbv2608.com/20261212/V8s75s0I/hls/b3.ts'), '分片换成绝对地址');
  assert.equal((manifest.match(/\.ts/g) || []).length, 3, '只保留 3 个正片分片');
  assert.ok(manifest.trimEnd().endsWith('#EXT-X-ENDLIST'));
});

test('无限臀山：中段插播广告被剔除，正片两段与密钥保留', async () => {
  const def = loadPlugin(path.join(root, 'sources/wxts.js'));
  assert.equal(def.version, '0.2.16');
  const key = 'AAAAAAAAAAAAAAAAAAAAAA==';
  const master = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=2000000,RESOLUTION=1280x704\n2000kb/hls/index.m3u8\n';
  const media = [
    '#EXTM3U',
    '#EXT-X-VERSION:3',
    '#EXT-X-TARGETDURATION:6',
    '#EXT-X-MEDIA-SEQUENCE:0',
    '#EXT-X-KEY:METHOD=NONE',
    '#EXTINF:3,',
    '/20261119/eklZ2YH9/1000kb/hls/ad1.ts',
    '#EXTINF:0.64,',
    '/20261119/eklZ2YH9/1000kb/hls/ad2.ts',
    '#EXT-X-DISCONTINUITY',
    '#EXT-X-KEY:METHOD=AES-128,URI="https://tsbfask.com:65/20251208/smAbXQLr/2000kb/hls/key.key",IV=0x00000000000000000000000000000000',
    '#EXTINF:3,',
    'https://tsbfask.com:65/20251208/smAbXQLr/2000kb/hls/m1.ts',
    '#EXTINF:3,',
    'https://tsbfask.com:65/20251208/smAbXQLr/2000kb/hls/m2.ts',
    '#EXT-X-DISCONTINUITY',
    '#EXTINF:3,',
    '/20261119/eklZ2YH9/1000kb/hls/ad3.ts',
    '#EXT-X-DISCONTINUITY',
    '#EXT-X-KEY:METHOD=AES-128,URI="https://tsbfask.com:65/20251208/smAbXQLr/2000kb/hls/key.key",IV=0x00000000000000000000000000000000',
    '#EXTINF:3,',
    'https://tsbfask.com:65/20251208/smAbXQLr/2000kb/hls/m3.ts',
    '#EXTINF:3,',
    'https://tsbfask.com:65/20251208/smAbXQLr/2000kb/hls/m4.ts',
    '#EXT-X-DISCONTINUITY',
    '#EXTINF:2.32,',
    '/20261119/eklZ2YH9/1000kb/hls/ad4.ts',
    '#EXT-X-ENDLIST',
    '',
  ].join('\n');
  const html = readResearch('wxts_play_dec.html');
  const ctx = ctxWith([
    {match: '/play/id/643994/sid/1/nid/1.html', body: html},
    {match: 'smAbXQLr/index.m3u8', body: master},
    {match: '2000kb/hls/index.m3u8', body: media},
    {match: '2000kb/hls/key.key', body: key},
  ]);
  const list = await def.videos.call(ctx, '643994-1-1');
  const manifest = list[0].hls && list[0].hls.manifest;
  assert.ok(manifest, '需要内联清单');
  assert.ok(!manifest.includes('eklZ2YH9'), '广告分片（含结尾贴片）都不应进入播放清单');
  assert.ok(!manifest.includes('#EXT-X-DISCONTINUITY'));
  assert.ok(manifest.includes('https://aoskkzzay.com/20251208/smAbXQLr/2000kb/hls/m1.ts'), '非 443 分片换成同域 443 镜像');
  assert.ok(manifest.includes('https://aoskkzzay.com/20251208/smAbXQLr/2000kb/hls/m2.ts'));
  assert.ok(manifest.includes('https://aoskkzzay.com/20251208/smAbXQLr/2000kb/hls/m3.ts'), '第二段正片也要保留');
  assert.ok(manifest.includes('https://aoskkzzay.com/20251208/smAbXQLr/2000kb/hls/m4.ts'));
  assert.equal((manifest.match(/\.ts/g) || []).length, 4, '只保留 4 个正片分片');
  assert.equal(Object.keys(list[0].hls.keys).length, 1, '密钥随清单一起下发');
  assert.ok(manifest.trimEnd().endsWith('#EXT-X-ENDLIST'), '结尾广告块被丢弃后 ENDLIST 仍要保留');
});

test('清单全是同源分段时不误删、只去掉不连续标记', async () => {
  const def = loadPlugin(path.join(root, 'sources/18j.js'));
  const master = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1000\n/20261212/V8s75s0I/index.m3u8\n';
  const media = [
    '#EXTM3U',
    '#EXT-X-TARGETDURATION:10',
    '#EXTINF:10,',
    '/20261212/V8s75s0I/hls/s1.ts',
    '#EXT-X-DISCONTINUITY',
    '#EXTINF:10,',
    '/20261212/V8s75s0I/hls/s2.ts',
    '#EXT-X-ENDLIST',
    '',
  ].join('\n');
  const play = '<script>var player_aaaa={"url":"https:\\/\\/2608.xbv2608.com\\/20261212\\/V8s75s0I\\/index.m3u8","encrypt":0}</script>';
  const ctx = ctxWith([
    {match: '/vod/play/id/255513/sid/1/nid/1.html', body: play},
    {match: 'V8s75s0I/index.m3u8', body: master},
    {match: 'V8s75s0I/hls/index.m3u8', body: media},
  ]);
  const list = await def.videos.call(ctx, '255513', '255513-1-1');
  const manifest = list[0].hls.manifest;
  assert.ok(manifest.includes('/20261212/V8s75s0I/hls/s1.ts'));
  assert.ok(manifest.includes('/20261212/V8s75s0I/hls/s2.ts'));
  assert.equal((manifest.match(/\.ts/g) || []).length, 2);
  assert.ok(!manifest.includes('#EXT-X-DISCONTINUITY'));
});

test('清单抓取：先不带 Referer，被拒后再带 Referer 重试', async () => {
  const def = loadPlugin(path.join(root, 'sources/18j.js'));
  const media = [
    '#EXTM3U',
    '#EXT-X-VERSION:3',
    '#EXT-X-TARGETDURATION:10',
    '#EXT-X-MEDIA-SEQUENCE:0',
    '#EXT-X-KEY:METHOD=NONE',
    '#EXTINF:3,',
    '/20261212/V8s75s0I/hls/a.ts',
    '#EXT-X-ENDLIST',
    '',
  ].join('\n');
  const play = '<script>var player_aaaa={"url":"https:\\/\\/2608.xbv2608.com\\/20261212\\/V8s75s0I\\/index.m3u8","encrypt":0}</script>';
  const ctx = ctxWith([
    {match: '/vod/play/id/255513/sid/1/nid/1.html', body: play},
    {
      match: 'V8s75s0I/hls/index.m3u8',
      // 首次不带 Referer 视为被浏览器传输拒绝，只有带 Referer 才返回清单。
      body: (url, options) => {
        if (!options || !options.headers || !options.headers.Referer) {
          throw Object.assign(new Error('不允许的请求头'), {code: 'CONFIG'});
        }
        return media;
      },
    },
    {
      match: 'V8s75s0I/index.m3u8',
      body: (url, options) => {
        if (!options || !options.headers || !options.headers.Referer) {
          throw Object.assign(new Error('不允许的请求头'), {code: 'CONFIG'});
        }
        return '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1000\nhls/index.m3u8\n';
      },
    },
  ]);
  const list = await def.videos.call(ctx, '255513', '255513-1-1');
  assert.ok(list[0].hls, '带 Referer 重试后应拿到清单');
  assert.ok(list[0].hls.manifest.includes('https://2608.xbv2608.com/20261212/V8s75s0I/hls/a.ts'));
});

test('18J.TV：清单抓取失败时按固定路径推导媒体清单', async () => {
  const def = loadPlugin(path.join(root, 'sources/18j.js'));
  const play = '<script>var player_aaaa={"url":"https:\\/\\/2608.xbv2608.com\\/20261212\\/V8s75s0I\\/index.m3u8","encrypt":0}</script>';
  const ctx = ctxWith([{match: '/vod/play/id/255513/sid/1/nid/1.html', body: play}]);
  const list = await def.videos.call(ctx, '255513', '255513-1-1');
  assert.equal(list[0].url, 'https://2608.xbv2608.com/20261212/V8s75s0I/hls/index.m3u8');
  assert.equal(list[0].hls, undefined);
});

test('18J.TV：发布跳转页不再触发常量赋值崩溃', async () => {
  const def = loadPlugin(path.join(root, 'sources/18j.js'));
  const list = readResearch('18j_dom.html');
  let siteCalls = 0;
  const ctx = ctxWith([
    {
      match: 'xn--b8-7t8d.18j.lat/zzz/index.php/vod/type/id/190.html',
      body: () => {
        siteCalls += 1;
        if (siteCalls === 1) throw Object.assign(new Error('网络连接失败'), {code: 'NETWORK'});
        return list;
      },
    },
    {match: 'www.18j.lat/zzz/index.php/vod/type/id/190.html', body: '<html><head><title>18J 新域名发布页</title></head><body><p>本站已更换访问域名，请点击下方按钮继续访问最新地址。</p><a href="https://xn--b8-7t8d.18j.lat/zzz/">新域名</a></body></html>'},
  ]);
  const page = await def.feed.call(ctx, 'new', {page: 1});
  assert.ok(page.items.length > 10);
});

test('无限臀山：非 443 密钥换成同域名 443 镜像后原生播放', async () => {
  const def = loadPlugin(path.join(root, 'sources/wxts.js'));
  const keyB64 = Buffer.from('3b87c9d6e8da88fc').toString('base64');
  const media = [
    '#EXTM3U',
    '#EXT-X-VERSION:3',
    '#EXT-X-TARGETDURATION:10',
    '#EXT-X-MEDIA-SEQUENCE:0',
    '#EXT-X-KEY:METHOD=NONE',
    '#EXTINF:3,',
    '/20251208/smAbXQLr/2000kb/hls/a.ts',
    '#EXT-X-DISCONTINUITY',
    '#EXT-X-KEY:METHOD=AES-128,URI="https://tsbfask.com:65/20251208/smAbXQLr/2000kb/hls/key.key",IV=0x00000000000000000000000000000000',
    '#EXTINF:3,',
    '/20251208/smAbXQLr/2000kb/hls/b.ts',
    '#EXT-X-ENDLIST',
    '',
  ].join('\n');
  const html = readResearch('wxts_play_dec.html');
  const ctx = ctxWith([
    {match: '/play/id/643994/sid/1/nid/1.html', body: html},
    {match: 'smAbXQLr/index.m3u8', body: '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1000000\n2000kb/hls/index.m3u8\n'},
    {match: '2000kb/hls/index.m3u8', body: media},
    {match: 'aoskkzzay.com/20251208/smAbXQLr/2000kb/hls/key.key', body: keyB64},
  ]);
  const list = await def.videos.call(ctx, '643994-1-1');
  assert.equal(list[0].format, 'hls');
  assert.ok(list[0].hls, '需要内联清单');
  const keys = list[0].hls.keys;
  assert.deepEqual(Object.keys(keys), ['https://aoskkzzay.com/20251208/smAbXQLr/2000kb/hls/key.key']);
  assert.equal(keys['https://aoskkzzay.com/20251208/smAbXQLr/2000kb/hls/key.key'], keyB64);
  assert.ok(list[0].hls.manifest.includes('URI="https://aoskkzzay.com/20251208/smAbXQLr/2000kb/hls/key.key"'), '密钥地址改成 443 镜像');
  assert.ok(!list[0].hls.manifest.includes('#EXT-X-DISCONTINUITY'));
});

test('ASMR.ONE：语言/媒体形态字段齐全', async () => {
  const def = loadPlugin(path.join(root, 'sources/asmrone.js'));
  assert.equal(def.version, '0.0.11');
  const works = [
    {id: 1, source_id: 'RJ00000001', title: '中文配音 作品', tags: [{name: '中文配音'}], has_subtitle: false},
    {id: 2, source_id: 'RJ00000002', title: '字幕作品', tags: [], has_subtitle: true},
    {id: 3, source_id: 'RJ00000003', title: '视频版 作品', tags: [{name: '视频版'}], has_video: true},
    {id: 4, source_id: 'RJ00000004', title: 'English original', tags: []},
    {id: 5, source_id: 'RJ00000005', title: '音画混合 作品', tags: [{name: '音画混合'}], has_video: true, has_audio: true},
  ];
  const ctx = ctxWith([{match: '/api/works', body: JSON.stringify({works, pagination: {currentPage: 1, pageSize: 20, totalCount: 3}})}]);
  const page = await def.feed.call(Object.assign(ctx, def), 'latest', {page: 1});
  assert.equal(page.items.length, 5);
  assert.equal(page.items[0].voiceLanguageStatus, 'chineseSpoken');
  assert.equal(page.items[1].voiceLanguageStatus, 'chineseSubtitled');
  assert.equal(page.items[2].voiceMediaForm, 'videoOnly');
  assert.equal(page.items[3].voiceLanguageStatus, 'foreignOriginal');
  assert.equal(page.items[4].voiceMediaForm, 'mixed');
});

test('全部 7 站点：视频媒体统一 native + session，不声明固定 CDN 域', async () => {
  const keys = ['yeshe', 'asmrone', 'avbebe', 'yhdm', '1anime', '18j', 'wxts'];
  for (const key of keys) {
    const def = loadPlugin(path.join(root, 'sources', key + '.js'));
    assert.ok(def.media, key + ' 需要媒体权限声明');
    assert.equal(def.media.mode, 'native', key + ' media.mode');
    assert.equal(def.media.scope, 'session', key + ' media.scope');
    assert.ok(def.media.origin.startsWith('https://'), key + ' media.origin');
    assert.equal(def.media.domains, undefined, key + ' 不应声明固定 CDN domains');
  }
  const oneanime = fs.readFileSync(path.join(root, 'sources/1anime.js'), 'utf8');
  assert.match(oneanime, /objectAfter\(html, 'player_aaaa'\)/);
  assert.ok(!/var\\s\+player_aaaa\\s\*=\\s\*\\(\\{\[\\s\\S\]\*\?\\}\\)/.test(oneanime));
  assert.match(fs.readFileSync(path.join(root, 'sources/yeshe.js'), 'utf8'), /formatOf\(url\)/);
});

test('18J.TV：活动线路、加密播放配置与网页地址拒绝', async () => {
  const def = loadPlugin(path.join(root, 'sources/18j.js'));
  const list = readResearch('18j_dom.html');
  const encrypted = `<script>var player_aaaa={"url":"${btoa('https://cdn.example.com/a.m3u8')}","encrypt":1}</script>`;
  const pageUrl = '<script>var player_aaaa={"url":"https://cdn.example.com/hls/123.html","encrypt":0}</script>';
  const ctx = Object.assign(ctxWith([
    {match: '/vod/play/id/255513/sid/1/nid/1.html', body: encrypted},
    {match: '/vod/play/id/255513/sid/1/nid/2.html', body: pageUrl},
    {match: '/vod/detail/id/255513.html', body: '<div class="detail-copy"><h1>测试</h1></div>'},
    {match: '/vod/type/id/190.html', body: list},
  ]), def, {config: {mirror: 'auto'}});
  const page = await def.feed.call(ctx, 'new', {page: 1});
  assert.ok(page.items.length > 0);
  assert.ok(page.items.every(item => item.url.startsWith('https://xn--b8-7t8d.18j.lat/zzz/index.php/vod/detail/id/')));
  const videos = await def.videos.call(ctx, '255513', '255513-1-1');
  assert.equal(videos[0].url, 'https://cdn.example.com/a.m3u8');
  assert.equal(videos[0].format, 'hls');
  await assert.rejects(def.videos.call(ctx, '255513', '255513-1-2'), error => {
    assert.equal(error.code, 'UNSUPPORTED');
    return true;
  });
});

test('ASMR.ONE：API 验证失败时打开网页而不是接口 JSON', async () => {
  const def = loadPlugin(path.join(root, 'sources/asmrone.js'));
  const ctx = {
    config: {},
    store: {get() { return ''; }, set() {}},
    http: {
      async json() {
        const error = new Error('站点验证暂未完成');
        error.code = 'CONFIRM_REQUIRED';
        throw error;
      },
    },
  };
  await assert.rejects(def.feed.call(ctx, 'latest', {page: 1}), error => {
    assert.equal(error.code, 'CLOUDFLARE');
    assert.equal(error.url, 'https://www.asmr.one/');
    return true;
  });
});



test('夜社：真实首页 100+ 条目均能解析出封面和活动线路链接', async () => {
  const def = loadPlugin(path.join(root, 'sources/yeshe.js'));
  const home = readResearch('yeshe_home.html');
  const ctx = Object.assign(ctxWith([{match: '/', body: home}]), def);
  const page = await def.feed.call(ctx, 'home', {page: 1});
  assert.ok(page.items.length >= 100);
  assert.ok(page.items.every(item => item.cover.startsWith('https://')));
  const proxied = page.items.filter(item => item.cover.startsWith('https://wsrv.nl/?url='));
  assert.ok(proxied.length > 0, '夜社失效图床封面应走代理');
  assert.ok(proxied.every(item => {
    const source = decodeURIComponent(item.cover.slice('https://wsrv.nl/?url='.length));
    return /(?:^|\.)(?:ejhx7q0rrrnhamudki\.com|yzzyimg\.online)$/i.test(new URL(source).hostname);
  }), '代理只改写到已失效的夜社图床');
  assert.ok(page.items.some(item => /^https:\/\/p\.lzp261211\.com\//.test(item.cover)), '可用图床仍保持直链');
  assert.ok(page.items.every(item => /^https:\/\/[^/]+\/(?:vod|art)detail/.test(item.url)));
});

test('夜社：一级分类 8 项对齐导航，子分类放进筛选', async () => {
  const def = loadPlugin(path.join(root, 'sources/yeshe.js'));
  assert.equal(same(def.feeds.map(feed => feed.label)), same(['首页', '视频', '动漫', '有声', '漫画', '写真', '小说', '影视']));
  assert.equal(def.feeds[0].options, undefined, '首页不带筛选');
  for (const feed of def.feeds.slice(1)) {
    if (feed.key === 'anime') continue;
    assert.equal(feed.options.length, 1, feed.label + ' 应有分类筛选');
    const option = feed.options[0];
    assert.equal(option.type, 'select');
    assert.equal(option.default, 'all');
    assert.equal(same(option.values[0]), same({value: 'all', label: '全部'}));
    assert.ok(option.values.length >= 2, feed.label + ' 筛选应有子分类');
  }
  const anime = def.feeds.find(feed => feed.key === 'anime');
  assert.equal(same(anime.options[0].values.map(row => row.label)),
    same(['全部', '同人作品', '动画卡通', '3D动漫', '中文动漫', '里番', '泡面番']));
  assert.equal(anime.options[0].default, 'all', '动漫默认展示全部');

  const listHtml = '<div class="modulemod"><div class="listwap"><div class="list">' +
    '<a href="/voddetail/718734.html" title="测试条目" class="pic"><img src="https://vods3.ejhx7q0rrrnhamudki.com/a.webp" />' +
    '<span class="type">热血动漫</span><span class="time">共3集</span></a>' +
    '<a href="/voddetail/718734.html" class="info"><div class="title">测试条目</div><div class="time">2026-12-13 11:12:42</div></a>' +
    '</div></div></div>';
  const rowHtml = '<div class="search"><div class="row cf"><div class="disrelative">' +
    '<a href="/voddetail/573931.html" class="blocka"><img src="https://vods3.ejhx7q0rrrnhamudki.com/a.jpg" />' +
    '<span class="type">视频</span></a></div><div class="spanlast l"><h3 class="title">' +
    '<a href="/voddetail/573931.html" title="作弊道具管理局的工作EX">作弊道具管理局的工作EX</a></h3>' +
    '<div><p><span>类型：</span><a href="/vodsearch/----%E9%87%8C%E7%95%AA---------.html">里番</a></p>' +
    '<p><span>时长：</span>19:45</p></div></div></div></div>';
  const ctx = Object.assign(ctxWith([{match: 'filter/7.html', body: readResearch('yeshe_front_tongren.html')}]), def);
  const animePage = await def.feed.call(ctx, 'anime', {page: 1, options: {cat: '7'}});
  assert.ok(ctx.seen[ctx.seen.length - 1].url.endsWith('/filter/7.html'), '动漫细分走新版筛选页');
  assert.equal(animePage.items.length, 30);
  assert.ok(animePage.items[0].cover.startsWith('https://'), '封面走绝对地址');

  const novelCtx = Object.assign(ctxWith([{match: 'type/', body: listHtml}]), def);
  await def.feed.call(novelCtx, 'novel', {page: 2, options: {cat: '30'}});
  assert.ok(novelCtx.seen[0].url.endsWith('/arttype/27-2.html'), '小说优先走旧版路由，翻页取 /arttype/27-2.html');

  const allCtx = Object.assign(ctxWith([{match: 'type/', body: listHtml}]), def);
  await def.feed.call(allCtx, 'video', {page: 1, options: {cat: 'all'}});
  assert.ok(allCtx.seen[0].url.endsWith('/vodtype/1.html'), '筛选全部应回到一级类型页');
});

test('夜社：新版 /type/ 路由 404 时自动回落旧版 /vodtype/ 路由', async () => {
  const def = loadPlugin(path.join(root, 'sources/yeshe.js'));
  const listHtml = '<div class="modulemod"><div class="listwap"><div class="list">' +
    '<a href="/voddetail/718734.html" title="测试条目" class="pic"><img src="https://vods3.ejhx7q0rrrnhamudki.com/a.webp" />' +
    '<span class="type">AI短剧</span><span class="time">共3集</span></a>' +
    '<a href="/voddetail/718734.html" class="info"><div class="title">测试条目</div><div class="time">2026-12-13 11:12:42</div></a>' +
    '</div></div></div>';
  const ctx = Object.assign(ctxWith([{match: '/vodtype/28.html', body: listHtml}]), def);
  const page = await def.feed.call(ctx, 'video', {page: 1, options: {cat: '13'}});
  assert.ok(ctx.seen[0].url.endsWith('/vodtype/28.html'), '视频子分类优先走旧版路由');
  assert.equal(page.items.length, 1);
  assert.equal(page.items[0].mediaKind, 'video');

});





test('夜社：动漫条目详情与播放走旧线路原有结构', async () => {
  const def = loadPlugin(path.join(root, 'sources/yeshe.js'));
  const ctx = Object.assign(ctxWith([
    {match: 'voddetail/354399.html', body: readResearch('yeshe_anime_detail.html')},
    {match: 'vodplay/354399-1-1.html', body: readResearch('yeshe_anime_play.html')},
  ]), def);
  const detail = await def.detail.call(ctx, '354399');
  assert.match(detail.title, /お仕置きされちゃうシャチ/);
  assert.ok(detail.cover.startsWith('https://'));
  const sources = await def.videos.call(ctx, '354399');
  assert.ok(sources.length >= 1);
  assert.match(sources[0].url, /\.m3u8$/);
  assert.equal(sources[0].format, 'hls');
});

test('夜社：新版前端可达时动漫按源站分类与排序展示', async () => {
  const def = loadPlugin(path.join(root, 'sources/yeshe.js'));
  const page = readResearch('yeshe_anime_front.html');
  const ctx = Object.assign(ctxWith([{match: 'filter/1.html', body: page}]), def);
  const res = await def.feed.call(ctx, 'anime', {page: 1});
  assert.ok(ctx.seen[ctx.seen.length - 1].url.endsWith('/filter/1.html'));
  assert.equal(res.items.length, 30);
  assert.equal(res.items[0].id, '261626');
  assert.match(res.items[0].title, /トリニティアイドル/);
  assert.equal(res.items[0].subtitle.split(' · ')[0], '同人作品');
  assert.equal(res.items[0].coverAspect, 16 / 9, '动漫封面按源站 16:9 卡片展示');
  assert.equal(res.total, 16823);
  assert.equal(res.hasNext, true);
});

test('夜社：新版前端细分走 /filter/{id}.html 并翻页', async () => {
  const def = loadPlugin(path.join(root, 'sources/yeshe.js'));
  const page = readResearch('yeshe_anime_front.html');
  const ctx = Object.assign(ctxWith([{match: 'filter/32/page/2.html', body: page}]), def);
  const res = await def.feed.call(ctx, 'anime', {page: 2, options: {cat: '32'}});
  assert.ok(ctx.seen[ctx.seen.length - 1].url.endsWith('/filter/32/page/2.html'));
  assert.equal(res.items.length, 30);
});

test('夜社：新版播放页可取动漫标题、封面与 m3u8', async () => {
  const def = loadPlugin(path.join(root, 'sources/yeshe.js'));
  const ctx = Object.assign(ctxWith([
    {match: 'play/261626/1/1.html', body: readResearch('yeshe_play_front.html')},
  ]), def);
  const detail = await def.detail.call(ctx, '261626');
  assert.match(detail.title, /トリニティアイドル/);
  assert.ok(detail.cover.startsWith('https://'));
  const sources = await def.videos.call(ctx, '261626');
  assert.ok(sources.length >= 1);
  assert.match(sources[0].url, /\.m3u8$/);
});

test('夜社：源站七份动漫页面均解析出 30 条并给出正确总数', async () => {
  const def = loadPlugin(path.join(root, 'sources/yeshe.js'));
  const cases = [
    ['all', 'yeshe_front_all.html', 16823, '261626'],
    ['7', 'yeshe_front_tongren.html', 6396, '261626'],
    ['8', 'yeshe_front_katon.html', 1706, '463450'],
    ['10', 'yeshe_front_3d.html', 3690, '264537'],
    ['9', 'yeshe_front_zhongwen.html', 1554, '257486'],
    ['32', 'yeshe_front_lifan.html', 2895, '275531'],
    ['33', 'yeshe_front_paomian.html', 582, '474763'],
  ];
  for (const [cat, file, total, firstId] of cases) {
    const path = 'filter/' + (cat === 'all' ? '1' : cat) + '.html';
    const ctx = Object.assign(ctxWith([{match: path, body: readResearch(file)}]), def);
    const res = await def.feed.call(ctx, 'anime', {page: 1, options: {cat}});
    assert.equal(res.items.length, 30, file + ' 条目数');
    assert.equal(res.total, total, file + ' 总数');
    assert.equal(res.items[0].id, firstId, file + ' 首条');
  }
});

test('夜社：发布页换了备用线路后能自动发现新域名', async () => {
  const def = loadPlugin(path.join(root, 'sources/yeshe.js'));
  const page = readResearch('yeshe_front_all.html');
  const pub = '<html><body><a href="https://newline.example.com/">优化线路 1</a>' +
    '<a href="https://yeshex.com/">主站</a></body></html>';
  const ctx = Object.assign(ctxWith([
    {match: 'superyemi.github.io', body: pub},
    {match: 'newline.example.com/filter/1.html', body: page},
  ]), def);
  const res = await def.feed.call(ctx, 'anime', {page: 1});
  assert.equal(res.items.length, 30);
  assert.equal(res.items[0].id, '261626');
  assert.ok(ctx.seen.some(row => row.url.indexOf('newline.example.com/filter/1.html') >= 0));
});

test('夜社：没有 atob 的运行环境也能解开备用线路的页面', async () => {
  const def = loadPlugin(path.join(root, 'sources/yeshe.js'), {noAtob: true});
  const page = readResearch('yeshe_front_all.html');
  const wrapped = '<script>var a="' + Buffer.from(page, 'utf8').toString('base64') + '"</script>';
  const ctx = Object.assign(ctxWith([{match: 'filter/1.html', body: wrapped}]), def);
  const res = await def.feed.call(ctx, 'anime', {page: 1});
  assert.equal(res.items.length, 30);
  assert.equal(res.items[0].id, '261626');
  assert.equal(res.total, 16823);
});

function ANIME_PAD() {
  return '<!-- ' + '夜社动漫列表页填充'.repeat(60) + ' -->';
}

test('夜社：动漫列表里的编号与旧站撞号时，详情与播放只走新版前端', async () => {
  const def = loadPlugin(path.join(root, 'sources/yeshe.js'));
  const animePage = '<html><body><div class="module-poster-items">' +
    '<a href="/play/327757/1/1.html" title="新版动漫A" class="module-poster-item module-item">' +
    '<div class="module-item-cover"><div class="module-item-pic">' +
    '<img class="lazy" src="https://vods3.wztswx5izri7ulks1e.com/c.jpg"><div class="type">动画卡通</div>' +
    '</div></div></a></div>' +
    '<div class="page_tip">当前 1/561 页 共 16823 条</div>' + ANIME_PAD() + '</body></html>';
  const ctx = Object.assign(ctxWith([
    {match: 'filter/1.html', body: animePage},
    {match: 'play/327757/1/1.html', body: readResearch('yeshe_play_front.html')},
  ]), def);
  const res = await def.feed.call(ctx, 'anime', {page: 1});
  assert.equal(res.items[0].id, '327757');
  const detail = await def.detail.call(ctx, '327757');
  assert.equal(detail.mediaKind, 'video');
  assert.ok(ctx.seen.some(row => row.url.indexOf('play/327757/1/1.html') >= 0), '应请求新版播放页');
  assert.ok(!ctx.seen.some(row => row.url.indexOf('/voddetail/327757.html') >= 0), '不能落到旧站同编号作品');
  const sources = await def.videos.call(ctx, '327757');
  assert.ok(sources.length >= 1);
  assert.equal(sources[0].format, 'hls');
});

test('夜社：旧站漫画与新版视频同编号时按旧站漫画解析，旧站失败也不串到新版', async () => {
  const def = loadPlugin(path.join(root, 'sources/yeshe.js'));
  const comic = '<html><body><h1>[猫岛礼] 绝对满欲[中漫]</h1>' +
    '<div class="detailpic"><img src="https://albs3.ejhx7q0rrrnhamudki.com/a.jpg"></div>' +
    '<div class="detailinfo"><a href="/vodtype/4.html">漫画</a></div>' +
    '<ul class="cartoonlist">' +
    '<li class="list"><span class="name">第1话</span><a class="btn" href="/vodplay/327757-1-1.html"></a></li>' +
    '<li class="list"><span class="name">第2话</span><a class="btn" href="/vodplay/327757-1-2.html"></a></li>' +
    '</ul></body></html>';
  const ctx = Object.assign(ctxWith([
    {match: 'voddetail/327757.html', body: comic},
    {match: 'play/327757/1/1.html', body: readResearch('yeshe_play_front.html')},
  ]), def);
  const detail = await def.detail.call(ctx, '327757', {id: '327757', url: 'https://yeshezy.cc/voddetail/327757.html'});
  assert.equal(detail.mediaKind, 'comic');
  assert.equal(detail.chapters.length, 2);
  assert.ok(!ctx.seen.some(row => row.url.indexOf('/play/327757/') >= 0), '旧站漫画不应请求新版播放页');

  // 旧线路全部 503 时直接报错，不能回落到新版同编号的视频。
  const flakyDef = loadPlugin(path.join(root, 'sources/yeshe.js'));
  const flaky = Object.assign(ctxWith([
    {match: 'yeshezy', body: () => { throw Object.assign(new Error('down'), {code: 'HTTP', status: 503}); }},
    {match: 'play/327757/1/1.html', body: readResearch('yeshe_play_front.html')},
  ]), flakyDef);
  await assert.rejects(() => flakyDef.detail.call(flaky, '327757', {id: '327757', url: 'https://yeshezy.cc/voddetail/327757.html'}));
  assert.ok(!flaky.seen.some(row => row.url.indexOf('/play/327757/') >= 0), '失败也不能串到新版');
});

test('夜社：详情预览地址优先决定来源，且后续播放沿用同一来源', async () => {
  const def = loadPlugin(path.join(root, 'sources/yeshe.js'));
  const animePage = '<html><body><div class="module-poster-items">' +
    '<a href="/play/327757/1/1.html" title="新版动漫A" class="module-poster-item module-item">' +
    '<div class="module-item-cover"><div class="module-item-pic">' +
    '<img class="lazy" src="https://vods3.wztswx5izri7ulks1e.com/c.jpg"><div class="type">动画卡通</div>' +
    '</div></div></a></div>' +
    '<div class="page_tip">当前 1/561 页 共 16823 条</div>' + ANIME_PAD() + '</body></html>';
  const comic = '<html><body><h1>旧站同编号漫画</h1>' +
    '<div class="detailpic"><img src="https://albs3.ejhx7q0rrrnhamudki.com/a.jpg"></div>' +
    '<ul class="cartoonlist"><li class="list"><span class="name">第1话</span>' +
    '<a class="btn" href="/vodplay/327757-1-1.html"></a></li></ul></body></html>';
  const chapterPage = '<html><body><div class="picslist">' +
    '<div class="list"><img data-original="https://albs3.ejhx7q0rrrnhamudki.com/1.jpg"></div>' +
    '<div class="list"><img data-original="https://albs3.ejhx7q0rrrnhamudki.com/2.jpg"></div>' +
    '</div></body></html>';
  const ctx = Object.assign(ctxWith([
    {match: 'filter/1.html', body: animePage},
    {match: 'voddetail/327757.html', body: comic},
    {match: 'vodplay/327757-1-1.html', body: chapterPage},
    {match: 'play/327757/1/1.html', body: readResearch('yeshe_play_front.html')},
  ]), def);
  await def.feed.call(ctx, 'anime', {page: 1});
  // 用户点的其实是旧站漫画条目：预览地址是旧站详情页，应走旧站。
  const legacy = await def.detail.call(ctx, '327757', {id: '327757', url: 'https://yeshezy.cc/voddetail/327757.html'});
  assert.equal(legacy.mediaKind, 'comic');
  assert.equal(legacy.title, '旧站同编号漫画');
  // 之后不带预览直接查章节，仍按旧站这条来。
  const pages = await def.chapter.call(ctx, '327757');
  assert.equal(pages.pages.length, 2);
  assert.ok(ctx.seen.some(row => row.url.endsWith('/vodplay/327757-1-1.html')));
});

test('夜社：旧站详情里的外部网页链接不算图片页，仍按视频解析', async () => {
  const def = loadPlugin(path.join(root, 'sources/yeshe.js'));
  const page = '<html><body><h1>某视频</h1>' +
    '<div class="detailpic"><img src="https://vods3.ejhx7q0rrrnhamudki.com/c.jpg"></div>' +
    '<div class="detailinfo"><a href="/vodtype/1.html">国产视频</a></div>' +
    '<ul class="videolist"><li class="list"><a class="link">第1集$https://example.com/watch/1.html</a></li></ul>' +
    '</body></html>';
  const ctx = Object.assign(ctxWith([
    {match: 'voddetail/616001.html', body: page},
  ]), def);
  const detail = await def.detail.call(ctx, '616001');
  assert.equal(detail.mediaKind, 'video');
  assert.equal(detail.chapters, null);
});

test('夜社：列表封面走代理前先按图床判断类型', async () => {
  const def = loadPlugin(path.join(root, 'sources/yeshe.js'));
  const list = '<html><body><div class="modulemod"><div class="listwap">' +
    '<div class="list"><a class="pic" href="/voddetail/719324.html" title="图片站图集">' +
    '<img src="https://albs3.wztswx5izri7ulks1e.com/cover.jpg"><span class="type">未知</span></a></div>' +
    '</div></div></body></html>';
  const ctx = Object.assign(ctxWith([
    {match: '/vodtype/1.html', body: list},
  ]), def);
  const res = await def.feed.call(ctx, 'video', {page: 1});
  assert.equal(res.items.length, 1);
  assert.ok(res.items[0].cover.indexOf('wsrv.nl') >= 0, '失效图床应改走代理');
  assert.equal(res.items[0].mediaKind, 'comic');
});



function same(value) { return JSON.stringify(value); }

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
