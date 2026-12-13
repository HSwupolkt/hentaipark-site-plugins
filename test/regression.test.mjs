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
  const sandbox = {Park, atob, btoa, decodeURIComponent, encodeURIComponent, URL, console, setTimeout, clearTimeout};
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
    },
  };
}

function readResearch(name) {
  return fs.readFileSync(path.join(research, name), 'utf8');
}

const tests = [];
function test(name, fn) { tests.push({name, fn}); }

test('索引：12 个站点、名称与软件域完整', async () => {
  const index = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8'));
  const expected = {
    yeshe: ['夜社', '成人视频'], asmrone: ['ASMR.ONE', '音声'], avbebe: ['AVBEBE', 'JAV'],
    '18j': ['18J.TV', '成人视频'], hjw01: ['海角网', '吃瓜'],
  };
  assert.equal(index.sources.length, 12);
  for (const source of index.sources) {
    assert.deepEqual([source.name, source.appDomain], expected[source.key], source.key);
    assert.match(source.url, new RegExp(`/sources/${source.key}\\.js$`));
    assert.match(source.sha256, /^[a-f0-9]{64}$/);
  }
  assert.ok(!JSON.stringify(index).includes('18J。电视'));
  assert.ok(!JSON.stringify(index).includes('"ASMR"'));
});

  assert.equal(same(def.feeds.map(feed => feed.label)), same(['COS', '套图', '里番', '3D', '同人', 'CG', '本本', '漫画']));
  assert.equal(def.defaultFeed, 'cos');
  assert.equal(def.type, 'comic');
  assert.equal(def.version, '0.2.5');
  const requested = [];
  const list = '<div class="list-col"><a href="/moehome-4-1.html" title="x"><img data-src="https://boom.other-cdn.com/a.jpg"></a></div>';
  const chapter = '<img class="comic_img" data-src="https://a.xunge.cyou/1.jpg"><img class="comic_img" data-src="https://a.xunge.cyou/2.jpg">';
  const ctx = ctxWith([{match: '/listinfo-', body: list}, {match: '/moeupup-', body: chapter}]);
  ctx.http.text = async (url) => {
    requested.push(url);
    return url.includes('moeupup') ? chapter : list;
  };
  for (const feed of def.feeds) {
    const page = await def.feed.call(ctx, feed.key, {page: 1});
    assert.equal(page.items[0].mediaKind, 'comic');
    assert.ok(page.items[0].cover.endsWith('/a.jpg'));
  }
  assert.equal(same(requested.map(url => /listinfo-(\d+)-/.exec(url)[1])), same(['1', '4', '19', '20', '21', '2', '3', '12']));
  const pages = await def.chapter.call(ctx, 'moehome-1-123', '_');
  assert.equal(pages.pages.length, 2);
  assert.ok(pages.pages.every(row => /xunge\.cyou/.test(row.url)));
});

test('AVBEBE：三处来源与自签名 CDN 过滤', async () => {
  const def = loadPlugin(path.join(root, 'sources/avbebe.js'));
  assert.equal(def.homepage, 'https://avbebe.org');
  assert.equal(same(def.domains), same(['avbebe.org', 'avbebe.com']));
  assert.equal(def.version, '0.1.8');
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
  assert.equal(def.version, '0.2.5');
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

test('海角网：图片 AES 解密、DPlayer 与视频直链', async () => {
  const def = loadPlugin(path.join(root, 'sources/hjw01.js'));
  assert.equal(same(def.feeds.map(feed => feed.label)), same(['海角首页', '海角热门', '今日更新', '海角原创', '海角乱伦', '热门吃瓜', '网黄精品', 'AI短剧', '绿帽淫妻']));
  assert.equal(def.defaultFeed, 'home');
  assert.equal(def.version, '0.2.8');
  assert.equal(def.imageDecrypt.type, 'aes-cbc');
  assert.equal(def.imageDecrypt.key, 'f5d965df75336270');
  assert.equal(def.media.mode, 'native');
  const detail = `<html><body><h1 class="novel-title">测试帖子</h1><div class="text text-content"><p>第一段</p><p>第二段</p><div class="videoplayer" data-video_id="v1" data-config='{"video":{"type":"hls","url":"https://cdn.example.com/a.m3u8","pic":"https://img.example.com/a.jpg"}}'></div></div></body></html>`;
  const ctx = ctxWith([{match: '/archives/123/', body: detail}]);
  const data = await def.detail.call(ctx, '123');
  assert.equal(same(data.content.filter(block => block.type === 'text').map(block => block.text)), same(['第一段', '第二段']));
  const video = data.content.find(block => block.type === 'video');
  assert.ok(video && video.id);
  const videos = await def.videos.call(ctx, '123', video.id);
  assert.equal(videos[0].url, 'https://cdn.example.com/a.m3u8');
  assert.equal(videos[0].format, 'hls');
});

test('海角网：旧线路 JS 跳转后自动跟随到新域名', async () => {
  const def = loadPlugin(path.join(root, 'sources/hjw01.js'));
  const redirect = `<html><body><a id="go" href="https://www.zduyxlivs.cc/">加载中...</a><script>document.getElementById('go').click()</script></body></html>`;
  const ctx = ctxWith([
    {match: 'hjwang47.com/', body: redirect},
    {match: 'www.zduyxlivs.cc/', body: readResearch('hjw01_dom.html')},
  ], {mirror: 'https://hjwang47.com'});
  const page = await def.feed.call(ctx, 'home', {page: 1});
  assert.ok(page.items.length > 0);
  assert.ok(ctx.seen.some(row => row.url.includes('www.zduyxlivs.cc')));
});

  assert.equal(def.version, '0.2.7');
  assert.equal(def.media.mode, 'native');
  assert.equal(def.media.origin, 'https://hd.huaduys.org');
  const list = readResearch('hd_dom.html');
  const listCtx = ctxWith([{match: 'hd.huaduys.org/', body: list}]);
  const page = await def.feed.call(listCtx, 'latest', {page: 1});
  assert.ok(page.items.length > 10);
  assert.ok(page.items[0].cover.startsWith('https://'));
  const catCtx = ctxWith([{match: '/vodshow/zhongziwuma-----------.html', body: list}]);
  const cat = await def.feed.call(catCtx, 'cnsub', {page: 1});
  assert.ok(cat.items.length > 10);
  assert.equal(catCtx.seen[0].url, 'https://hd.huaduys.org/vodshow/zhongziwuma-----------.html');
  const play = `<script>window.MacPlayerConfig = {"url":"https:\\/\\/cdn.example.com\\/hd.m3u8","encrypt":0};</script>`;
  const ctx = ctxWith([{match: '/vodplay/14460-1-1.html', body: play}]);
  const videos = await def.videos.call(ctx, '14460', '14460-1-1');
  assert.equal(videos[0].url, 'https://cdn.example.com/hd.m3u8');
  assert.equal(videos[0].format, 'hls');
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
    assert.equal(error.url, 'https://18j.tv');
    return true;
  });
  await assert.rejects(def.feed.call(failing(410), 'new', {page: 1}), error => {
    assert.equal(error.code, 'NETWORK');
    assert.match(error.message, /分类页/);
    return true;
  });
  await assert.rejects(def.detail.call(failing(410), '38205'), error => {
    assert.equal(error.code, 'NOT_FOUND');
    return true;
  });
});

test('封面 URL：跳过 data/loading 占位并选真实懒加载地址', async () => {
  const def = loadPlugin(path.join(root, 'sources/18j.js'));
  const html = '<div class="box"><a href="/v/777/" title="测试封面">'
    + '<img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==">'
    + '<img src="https://18j.tv/template/loading.gif">'
    + '<img data-src="//img.cdn2025.life/cover/777.jpg">'
    + '</a></div>';
  const ctx = ctxWith([{match: '18j.tv/', body: html}]);
  const page = await def.feed.call(ctx, 'new', {page: 1});
  assert.equal(page.items[0].cover, 'https://img.cdn2025.life/cover/777.jpg');
});

test('封面：全部原生加载，使用稳定站点 Referer 并跳过占位图', async () => {
  const readDef = key => loadPlugin(path.join(root, 'sources', key + '.js'));
  const one = readDef('1anime');
  assert.equal(one.imageNetwork, undefined);
  assert.match(one.imageHeaders.Referer, /^https:\/\//);
  assert.deepEqual(Object.keys(one.imageHeaders), ['Referer']);
  const yeshe = readDef('yeshe');
  assert.match(yeshe.imageHeaders.Referer, /^https:\/\//);
  assert.equal(yeshe.imageNetwork, undefined);
  assert.deepEqual(Object.keys(yeshe.imageHeaders), ['Referer']);
  const j18 = readDef('18j');
  assert.equal(j18.imageNetwork, undefined);
  assert.match(j18.imageHeaders.Referer, /^https:\/\//);
  const hjw = readDef('hjw01');
  assert.equal(hjw.imageNetwork, undefined);
  assert.equal(hjw.imageDecrypt.type, 'aes-cbc');
  assert.match(hjw.imageHeaders.Referer, /^https:\/\//);
  const wxts = readDef('wxts');
  assert.equal(wxts.imageNetwork, undefined);
  assert.equal(wxts.imageHeaders.Referer, undefined);
  const avbebe = readDef('avbebe');
  assert.equal(avbebe.imageNetwork, undefined);
  assert.match(avbebe.imageHeaders.Referer, /^https:\/\//);
    const def = readDef(key);
    assert.equal(def.imageNetwork, undefined, key + ' 不应保留浏览器封面回退');
    assert.deepEqual(Object.keys(def.imageHeaders), ['Referer'], key + ' 图片请求头只保留 Referer');
    assert.match(def.imageHeaders.Referer, /^https:\/\//, key + ' Referer 必须是 HTTPS');
  }
  assert.deepEqual(Object.keys(readDef('wxts').imageHeaders), []);
});

test('播放：不声明旧 WebView 网页回退，避免“请更新 Android System WebView”', async () => {
  for (const key of keys) {
    const def = loadPlugin(path.join(root, 'sources', key + '.js'));
    assert.equal(def.webVideo, undefined, key + ' 不应声明 webVideo');
  }
});

  assert.equal(def.version, '0.2.7');
  assert.equal(def.media.mode, 'native');
  assert.equal(same(def.feeds.map(feed => feed.label)), same(['最近更新', '热门', '最多观看']));
  const urls = [];
  const data = {total: 1, data: [{shortUUID: 'abcdef12', name: '测试', duration: 120, thumbnailPath: '/lazy-static/thumb.jpg', streamingPlaylists: [{playlistUrl: '/lazy-static/master.m3u8'}]}]};
  const ctx = ctxWith([{match: '/api/v1/videos?', body: JSON.stringify(data)}, {match: '/api/v1/videos/abcdef12', body: JSON.stringify(data.data[0])}]);
  const old = ctx.http.json;
  ctx.http.json = async (url, options) => { urls.push(url); return await old(url, options); };
  const page = await def.feed.call(ctx, 'latest', {page: 1});
  assert.equal(page.items[0].mediaKind, 'video');
  assert.match(urls[0], /sort=-publishedAt/);
  const detail = await def.detail.call(ctx, 'abcdef12');
  assert.equal(detail.singleChapterId, '_');
  const videos = await def.videos.call(ctx, 'abcdef12');
  assert.equal(videos[0].format, 'hls');
});

  assert.equal(def.version, '0.2.8');
  assert.equal(def.media.mode, 'native');
  const store = new Map();
  const ctx = ctxWith([{match: '/play/102289.html', body: html}]);
  ctx.store.get = (key, fallback) => store.has(key) ? store.get(key) : fallback;
  const detail = await def.detail.call(ctx, '102289');
  assert.ok(detail.title.startsWith('HUNTC-330'));
  assert.equal(detail.cover, 'https://img.example.com/cover.jpg');
  const videos = await def.videos.call(ctx, '102289');
  assert.ok(videos[0].url.startsWith('https://'));
  assert.equal(videos[0].format, 'hls');
});

test('18J.TV：真实列表、嵌套 player_aaaa 与原生 HLS', async () => {
  const def = loadPlugin(path.join(root, 'sources/18j.js'));
  assert.equal(def.version, '0.2.6');
  assert.equal(def.media.mode, 'native');
  const list = readResearch('18j_dom.html');
  const listCtx = ctxWith([{match: '18j.tv/', body: list}]);
  const page = await def.feed.call(listCtx, 'new', {page: 1});
  assert.ok(page.items.length > 10);
  assert.equal(page.items[0].mediaKind, 'video');
  const catCtx = ctxWith([{match: '/show/1/by/time/', body: list}]);
  const cat = await def.feed.call(catCtx, 'cn', {page: 1});
  assert.ok(cat.items.length > 10);
  assert.equal(catCtx.seen[0].url, 'https://18j.tv/show/1/by/time/');
  const play = `<html><h1 class="play-title">测试</h1><script>var player_aaaa={"url":"https:\\/\\/cdn.example.com\\/a.m3u8","encrypt":0,"vod_data":{"vod_name":"测试","vod_class":"日韩"}};</script></html>`;
  const ctx = ctxWith([{match: '/v/38205', body: play}]);
  const detail = await def.detail.call(ctx, '38205');
  assert.equal(detail.title, '测试');
  const videos = await def.videos.call(ctx, '38205', '38205-1-1');
  assert.equal(videos[0].format, 'hls');
  assert.equal(videos[0].headers.Referer, 'https://18j.tv/');
});

test('无限臀山：真实播放页解包、第三方 CDN 原生播放', async () => {
  const def = loadPlugin(path.join(root, 'sources/wxts.js'));
  assert.equal(def.version, '0.2.7');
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

test('ASMR.ONE：语言/媒体形态字段齐全', async () => {
  const def = loadPlugin(path.join(root, 'sources/asmrone.js'));
  assert.equal(def.version, '0.0.9');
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

test('全部 12 站点：视频媒体统一 native + session，不声明固定 CDN 域', async () => {
  for (const key of keys) {
    const def = loadPlugin(path.join(root, 'sources', key + '.js'));
    assert.ok(def.media, key + ' 需要媒体权限声明');
    assert.equal(def.media.mode, 'native', key + ' media.mode');
    assert.equal(def.media.scope, 'session', key + ' media.scope');
    assert.ok(def.media.origin.startsWith('https://'), key + ' media.origin');
    assert.equal(def.media.domains, undefined, key + ' 不应声明固定 CDN domains');
  }
  const hjw = fs.readFileSync(path.join(root, 'sources/hjw01.js'), 'utf8');
  assert.match(hjw, /imageDecrypt:/);
  const oneanime = fs.readFileSync(path.join(root, 'sources/1anime.js'), 'utf8');
  assert.match(oneanime, /objectAfter\(html, 'player_aaaa'\)/);
  assert.ok(!/var\\s\+player_aaaa\\s\*=\\s\*\\(\\{\[\\s\\S\]\*\?\\}\\)/.test(oneanime));
  assert.match(fs.readFileSync(path.join(root, 'sources/yeshe.js'), 'utf8'), /formatOf\(url\)/);
    const source = fs.readFileSync(path.join(root, 'sources', key + '.js'), 'utf8');
    assert.ok(!/media: \{mode: 'browser'/.test(source), key + ' 不应使用 browser 媒体');
  }
});

test('18J.TV：活动线路、加密播放配置与网页地址拒绝', async () => {
  const def = loadPlugin(path.join(root, 'sources/18j.js'));
  const list = readResearch('18j_dom.html');
  const encrypted = `<script>var player_aaaa={"url":"${btoa('https://cdn.example.com/a.m3u8')}","encrypt":1}</script>`;
  const pageUrl = '<script>var player_aaaa={"url":"https://cdn.example.com/hls/123.html","encrypt":0}</script>';
  const ctx = Object.assign(ctxWith([
    {match: '/v/38205-1-1/', body: encrypted},
    {match: '/v/38205-1-2/', body: pageUrl},
    {match: '/v/38205/', body: '<h1>测试</h1>'},
    {match: '/', body: list},
  ]), def, {config: {mirror: 'https://www.18j.tv'}});
  const page = await def.feed.call(ctx, 'new', {page: 1});
  assert.ok(page.items.length > 0);
  assert.ok(page.items.every(item => item.url.startsWith('https://www.18j.tv/v/')));
  const videos = await def.videos.call(ctx, '38205', '38205-1-1');
  assert.equal(videos[0].url, 'https://cdn.example.com/a.m3u8');
  assert.equal(videos[0].format, 'hls');
  await assert.rejects(def.videos.call(ctx, '38205', '38205-1-2'), error => {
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

  const ctx = {
    store: {get() { return ''; }, set() {}},
    http: {
      async text() { return '<html><head><title>站点维护中</title></head><body>请稍后再试</body></html>'; },
    },
  };
  await assert.rejects(def.feed.call(ctx, 'home', {page: 1}), error => {
    assert.notEqual(error.message, '页面数据解析失败');
    assert.equal(error.code, 'UNSUPPORTED');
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
  assert.ok(page.items.every(item => /^https:\/\/[^/]+\/(?:vod|art)detail/.test(item.url)));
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
