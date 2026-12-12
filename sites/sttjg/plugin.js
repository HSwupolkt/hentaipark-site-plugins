(function () {
'use strict';

// 爱妃视频（sttjg.com）：JS 注入型 SPA。
// 所有页面数据都在 loading({...}) 里；标题是“每段 base32 -> Unicode 码点”，
// 播放地址是把 base64 字符串反转后解码。列表封面配置在 config.image。
const BASE = 'https://sttjg.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const FEEDS = [
  {key: 'home', label: '网站首页', tid: ''},
  {key: 'cn', label: '国产视频', tid: '1'},
  {key: 'beauty', label: '美女正妹', tid: '2'},
  {key: 'studio', label: '传媒映画', tid: '3'},
  {key: 'tanhua', label: '国产探花', tid: '4'},
  {key: 'japan', label: '日本精选', tid: '5'},
  {key: 'subtitle', label: '中文字幕', tid: '6'},
  {key: 'west', label: '欧美精选', tid: '7'},
  {key: 'self', label: '自拍偷拍', tid: '8'},
  {key: 'creampie', label: '强制中出', tid: '9'},
  {key: 'leak', label: '吃瓜黑料', tid: '10'},
  {key: 'face', label: '明星换脸', tid: '11'},
  {key: 'actress', label: '人气女优', tid: '12'},
  {key: 'story', label: '剧情解说', tid: '13'},
  {key: 'live', label: '美女直播', tid: '14'},
  {key: 'movie', label: '伦理电影', tid: '15'},
  {key: 'anime', label: '动漫番剧', tid: '16'},
  {key: 'youai', label: '尤爱视频', tid: '17'},
  {key: 'goddess', label: '女神视频', tid: '18'},
  {key: 'red', label: '红颜视频', tid: '19'},
  {key: 'stunner', label: '尤物视频', tid: '20'},
];

function textOf(node) {
  return node ? String(Park.html.text(node) || '').replace(/\s+/g, ' ').trim() : '';
}
function pageOf(value) {
  return Math.max(1, Math.floor(Number(value) || 1));
}
function abs(value, base) {
  let s = String(value || '').trim();
  if (!s) return '';
  if (s.startsWith('//')) return 'https:' + s;
  if (/^https?:\/\//i.test(s)) return s;
  const root = String(base || BASE).replace(/\/+$/, '');
  return root + (s.charAt(0) === '/' ? s : '/' + s);
}
function decodeTitle(encoded) {
  const raw = String(encoded || '').trim();
  if (!raw) return '';
  return raw.split('-').map(part => {
    if (!part) return '';
    try {
      const code = parseInt(part, 32);
      if (!Number.isFinite(code) || code < 0x20) return part;
      return String.fromCodePoint(code);
    } catch (_) {
      return part;
    }
  }).join('');
}
function decodeUrl(encoded) {
  let s = String(encoded || '').trim();
  if (!s) return '';
  try {
    const reversed = s.split('').reverse().join('');
    const decoded = atob(reversed);
    if (/^https?:\/\//i.test(decoded)) return decoded;
  } catch (_) {}
  if (/^https?:\/\//i.test(s)) return s;
  return '';
}
function loadingDataOf(html) {
  const m = /loading\((\{[\s\S]*?\})\);/.exec(String(html || ''));
  if (!m) return null;
  try { return JSON.parse(m[1]); } catch (_) { return null; }
}
function configImage(data) {
  const config = data && data.config;
  return config && (config.image || config.img || config.cdn) || BASE;
}
function itemOf(item, imageBase) {
  if (!item || item.id === undefined) return null;
  const id = String(item.id);
  const encoded = String(item.name || '');
  const title = decodeTitle(encoded) || encoded || ('作品 ' + id);
  return {
    id,
    title,
    cover: abs(item.src || item.pic || item.cover || '', imageBase),
    coverAspect: 0.75,
    mediaKind: 'video',
    url: BASE + '/play/' + id + '.html',
  };
}
function listOf(raw, imageBase) {
  const out = [];
  const seen = new Set();
  (Array.isArray(raw) ? raw : []).forEach(item => {
    const row = itemOf(item, imageBase);
    if (!row || seen.has(row.id)) return;
    seen.add(row.id);
    out.push(row);
  });
  return out;
}
function archivesOf(data) {
  const archives = data && data.archives;
  if (!archives) return {items: [], pagination: {}};
  if (Array.isArray(archives)) {
    return {items: archives.reduce((all, section) => all.concat(Array.isArray(section.data) ? section.data : []), []), pagination: {}};
  }
  return {items: Array.isArray(archives.data) ? archives.data : [], pagination: archives.paging || {}};
}
async function getData(app, path) {
  let html;
  try {
    html = await app.http.text(BASE + path, {
      timeout: 20000,
      headers: {'User-Agent': UA, Referer: BASE + '/', Accept: 'text/html,application/xhtml+xml'},
    });
  } catch (error) {
    if (error && error.code === 'NOT_FOUND') throw Park.error('NOT_FOUND', '视频不存在或已下架');
    throw Park.error('NETWORK', '网络连接失败，请稍后重试');
  }
  const data = loadingDataOf(html);
  if (!data) throw Park.error('PARSE', '页面数据解析失败');
  return data;
}
async function listPage(app, path) {
  const data = await getData(app, path);
  const archive = archivesOf(data);
  const items = listOf(archive.items, configImage(data));
  const count = Number(archive.pagination && archive.pagination.count) || 0;
  return {items, pageCount: count};
}

Park.register({
  key: 'sttjg',
  name: '爱妃视频',
  version: '0.2.0',
  minAppVersion: '0.13.3',
  apiVersion: 2,
  type: 'video',
  category: 'adult',
  color: '#AB47BC',
  language: 'zh',
  homepage: BASE,
  description: '爱妃视频：网站首页、国产、日本、欧美、字幕、尤爱、女神、红颜、尤物等 20 个分类，支持搜索和浏览器 HLS 播放',
  domains: ['sttjg.com'],
  linkPatterns: ['sttjg\\.com/play/(\\d+)\\.html'],
  idPattern: '^(\\d+)$',
  idExample: '102289',
  imageHeaders: {Referer: BASE + '/', 'User-Agent': UA},
  network: {
    mode: 'auto',
    vpnHint: true,
    headers: {'User-Agent': UA, Referer: BASE + '/', 'Accept-Language': 'zh-CN,zh;q=0.9'},
  },
  media: {mode: 'browser', scope: 'session', origin: BASE},
  defaultFeed: 'home',
  feeds: FEEDS.map(feed => ({key: feed.key, label: feed.label})),
  searchHint: '搜索片名、番号或演员',

  async feed(key, request = {}) {
    const feed = FEEDS.find(row => row.key === key) || FEEDS[0];
    const page = pageOf(request.page);
    let path;
    if (key === 'home') path = '/';
    else path = page === 1 ? '/type/' + feed.tid + '.html' : '/type/' + feed.tid + '-' + page + '.html';
    const result = await listPage(this, path);
    const next = result.items.length > 0 && (result.pageCount ? page < result.pageCount : result.items.length >= 20);
    return {items: result.items, page, hasNext: next, ...(next ? {cursor: String(page + 1)} : {})};
  },

  async search(request = {}) {
    const keyword = String(request.keyword || '').trim();
    const page = pageOf(request.page);
    if (!keyword) return {items: [], page: 1, hasNext: false};
    let path = '/search/' + encodeURIComponent(keyword) + '.html';
    if (page > 1) path += '?page=' + page;
    const result = await listPage(this, path);
    const next = result.items.length > 0 && (result.pageCount ? page < result.pageCount : result.items.length >= 20);
    return {items: result.items, page, hasNext: next, ...(next ? {cursor: String(page + 1)} : {})};
  },

  async detail(id) {
    const value = String(id || '').trim();
    if (!/^\d+$/.test(value)) throw Park.error('NOT_FOUND', '视频不存在或已下架');
    const data = await getData(this, '/play/' + value + '.html');
    const play = data && data.data && data.data.play;
    if (!play) throw Park.error('NOT_FOUND', '视频不存在或已下架');
    const title = decodeTitle(play.name) || String(value);
    const url = decodeUrl(play.url);
    if (!url) throw Park.error('UNSUPPORTED', '该视频没有可用的播放地址');
    return {
      id: value,
      title,
      subtitle: '爱妃视频',
      cover: '',
      coverAspect: 1.33,
      mediaKind: 'video',
      language: 'zh',
      description: title,
      url: BASE + '/play/' + value + '.html',
      singleChapterId: '_',
    };
  },

  async videos(id) {
    const value = String(id || '').trim();
    if (!/^\d+$/.test(value)) throw Park.error('NOT_FOUND', '视频不存在或已下架');
    const data = await getData(this, '/play/' + value + '.html');
    const play = data && data.data && data.data.play;
    const url = play ? decodeUrl(play.url) : '';
    if (!url) throw Park.error('UNSUPPORTED', '该视频没有可用的播放地址');
    return [{
      url,
      label: '原画',
      preferred: true,
      ...( /\.m3u8(?:$|\?)/i.test(url) ? {format: 'hls'} : {}),
    }];
  },
});
})();
