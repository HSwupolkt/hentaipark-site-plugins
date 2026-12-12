(function () {
'use strict';

// 无限臀山（wxts.wuxiants773.com）：MacCMS 视频站。
// 页面外层是 document.write(decodeURIComponent(atob(...)))，解析前必须先解包。
// 列表卡片 li > a.thumbnail + .video-info；播放页 player_aaaa 直接给 m3u8。
const BASE = 'https://wxts.wuxiants773.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const FEEDS = [
  {key: 'latest', label: '最新', path: ''},
  {key: 'self', label: '偷拍自拍', tid: '2'},
  {key: 'cn', label: '国产精品', tid: '3'},
  {key: 'ethics', label: '伦理三级', tid: '4'},
  {key: 'live', label: '主播大秀', tid: '5'},
  {key: 'leak', label: '网曝黑料', tid: '6'},
  {key: 'sub', label: '中文字幕', tid: '21'},
  {key: 'anime', label: '卡通动漫', tid: '28'},
  {key: 'madou', label: '麻豆传媒', tid: '33'},
  {key: 'tangxin', label: '糖心传媒', tid: '52'},
  {key: 'west', label: '欧美精品', tid: '65'},
];

function textOf(node) {
  return node ? String(Park.html.text(node) || '').replace(/\s+/g, ' ').trim() : '';
}
function abs(value) {
  let s = String(value || '').trim();
  if (!s) return '';
  if (s.startsWith('//')) return 'https:' + s;
  if (/^https?:\/\//i.test(s)) return s;
  return BASE + (s.charAt(0) === '/' ? s : '/' + s);
}
function pageOf(value) {
  return Math.max(1, Math.floor(Number(value) || 1));
}
function unwrap(html) {
  let s = String(html || '');
  for (let i = 0; i < 2; i++) {
    const m = /atob\(["']([^"']+)["']\)/.exec(s);
    if (!m) break;
    try {
      s = decodeURIComponent(atob(m[1]));
    } catch (error) {
      try { s = atob(m[1]); } catch (_) { break; }
    }
  }
  return s;
}
function playIdOf(href) {
  const m = /\/index\.php\/vod\/play\/id\/(\d+)\/sid\/(\d+)\/nid\/(\d+)\.html/.exec(String(href || ''));
  return m ? m[1] + '-' + m[2] + '-' + m[3] : '';
}
function playPath(id) {
  const value = String(id || '').trim();
  const m = /^(\d+)(?:-(\d+)-(\d+))?$/.exec(value);
  if (!m) return '';
  return '/index.php/vod/play/id/' + m[1] + '/sid/' + (m[2] || '1') + '/nid/' + (m[3] || '1') + '.html';
}
function cardOf(box, link) {
  const id = playIdOf(link && link.getAttribute('href'));
  if (!id) return null;
  const titleNode = box.querySelector('.video-info h5 a, h5 a');
  const title = String((titleNode && titleNode.getAttribute('title')) || textOf(titleNode) || (link && link.getAttribute('title')) || '').trim();
  if (!title) return null;
  const img = box.querySelector('img');
  const cover = img ? (img.getAttribute('data-src') || img.getAttribute('data-original') || img.getAttribute('src') || '') : '';
  const subtitle = textOf(box.querySelector('.video-info p, p'));
  return {
    id,
    title,
    subtitle,
    cover: abs(cover),
    coverAspect: 1.33,
    mediaKind: 'video',
    url: BASE + playPath(id),
  };
}
function cardsOf(doc) {
  const out = [];
  const seen = new Set();
  doc.querySelectorAll('li, .grid-item, .video-item').forEach(box => {
    const link = box.querySelector('a[href*="/vod/play/id/"]');
    if (!link) return;
    const item = cardOf(box, link);
    if (!item || seen.has(item.id)) return;
    seen.add(item.id);
    out.push(item);
  });
  if (!out.length) {
    doc.querySelectorAll('a[href*="/vod/play/id/"]').forEach(link => {
      const item = cardOf(link.closest('li,div,article') || link.parentElement, link);
      if (item && !seen.has(item.id)) { seen.add(item.id); out.push(item); }
    });
  }
  return out;
}
function pagePath(feed, page) {
  if (feed.key === 'latest') {
    return page > 1 ? '/index.php/vod/show/id/1/page/' + page + '.html' : '/';
  }
  return page > 1
    ? '/index.php/vod/type/id/' + feed.tid + '/page/' + page + '.html'
    : '/index.php/vod/type/id/' + feed.tid + '.html';
}
function hasNextPage(doc, page) {
  return Array.from(doc.querySelectorAll('a')).some(a => textOf(a) === '下一页' || /下一页|next/i.test(String(a.getAttribute('aria-label') || '')));
}
async function getHtml(app, path) {
  let lastError = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    let html;
    try {
      html = await app.http.text(BASE + path, {
        timeout: 20000,
        headers: {'User-Agent': UA, Referer: BASE + '/', Accept: 'text/html,application/xhtml+xml'},
      });
    } catch (error) {
      lastError = error;
      if (error && error.code === 'NOT_FOUND') throw Park.error('NOT_FOUND', '视频不存在或已下架');
      if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 700));
      continue;
    }
    html = unwrap(html);
    if (html && html.length > 80 && !/upstream connect error|请求被禁止访问/i.test(html.slice(0, 2000))) return html;
    if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 700));
  }
  if (lastError && lastError.code === 'NOT_FOUND') throw Park.error('NOT_FOUND', '视频不存在或已下架');
  throw Park.error('NETWORK', '网络连接失败，请稍后重试');
}
function playerOf(html) {
  const m = /var\s+player_aaaa\s*=\s*(\{[\s\S]*?\})\s*<\/script>/.exec(html);
  if (!m) return null;
  try { return JSON.parse(m[1]); } catch (_) { return null; }
}

Park.register({
  key: 'wxts',
  name: '无限臀山',
  version: '0.2.0',
  minAppVersion: '0.13.3',
  apiVersion: 2,
  type: 'video',
  category: 'adult',
  color: '#FB8C00',
  language: 'zh',
  homepage: BASE,
  description: '无限臀山：最新、分类、搜索与浏览器 HLS 播放',
  domains: ['wuxiants773.com'],
  linkPatterns: ['wuxiants773\\.com/index\\.php/vod/play/id/(\\d+)/sid/\\d+/nid/\\d+\\.html'],
  idPattern: '^(\\d+(?:-\\d+-\\d+)?)$',
  idExample: '643994-1-1',
  imageHeaders: {Referer: BASE + '/', 'User-Agent': UA},
  network: {
    mode: 'auto',
    vpnHint: true,
    headers: {'User-Agent': UA, Referer: BASE + '/', 'Accept-Language': 'zh-CN,zh;q=0.9'},
  },
  media: {mode: 'browser', scope: 'session', origin: BASE},
  defaultFeed: 'latest',
  feeds: FEEDS.map(feed => ({key: feed.key, label: feed.label})),
  searchHint: '搜索视频标题；也可直接粘贴播放页链接',

  async feed(key, request = {}) {
    const feed = FEEDS.find(row => row.key === key) || FEEDS[0];
    const page = pageOf(request.page);
    const doc = Park.html.parse(await getHtml(this, pagePath(feed, page)));
    const items = cardsOf(doc);
    const next = items.length > 0 && (hasNextPage(doc, page) || items.length >= 20);
    return {items, page, hasNext: next, ...(next ? {cursor: String(page + 1)} : {})};
  },

  async search(request = {}) {
    const keyword = String(request.keyword || '').trim();
    const page = pageOf(request.page);
    if (!keyword) return {items: [], page: 1, hasNext: false};
    let path = '/index.php/vod/search.html?wd=' + encodeURIComponent(keyword);
    if (page > 1) path += '&page=' + page;
    const doc = Park.html.parse(await getHtml(this, path));
    const items = cardsOf(doc);
    const next = items.length > 0 && (hasNextPage(doc, page) || items.length >= 20);
    return {items, page, hasNext: next, ...(next ? {cursor: String(page + 1)} : {})};
  },

  async detail(id) {
    const path = playPath(id);
    if (!path) throw Park.error('NOT_FOUND', '视频不存在或已下架');
    const html = await getHtml(this, path);
    const data = playerOf(html);
    if (!data) throw Park.error('UNSUPPORTED', '播放页没有可读取的播放器配置');
    const vod = data.vod_data || {};
    const title = String(vod.vod_name || '').trim() || String(id);
    return {
      id: String(id),
      title,
      subtitle: String(vod.vod_class || '').trim(),
      cover: abs(data.poster || ''),
      coverAspect: 1.33,
      mediaKind: 'video',
      language: 'zh',
      description: String(vod.vod_blurb || vod.vod_content || '').trim(),
      url: BASE + path,
      singleChapterId: '_',
    };
  },

  async videos(id) {
    const path = playPath(id);
    if (!path) throw Park.error('NOT_FOUND', '视频不存在或已下架');
    const html = await getHtml(this, path);
    const data = playerOf(html);
    if (!data) throw Park.error('UNSUPPORTED', '播放页没有可读取的播放器配置');
    if (Number(data.encrypt) === 1) throw Park.error('UNSUPPORTED', '该视频播放地址已加密');
    let url = String(data.url || data.video || data.src || '').trim().replace(/&amp;/g, '&');
    if (url.startsWith('//')) url = 'https:' + url;
    else if (url.startsWith('/')) url = BASE + url;
    else if (/^http:\/\//i.test(url)) url = url.replace(/^http:/i, 'https:');
    if (!url || !/^https:\/\//i.test(url)) throw Park.error('UNSUPPORTED', '该视频没有可用的直链播放地址');
    return [{
      url,
      label: '原画',
      preferred: true,
      ...( /\.m3u8(?:$|\?)/i.test(url) ? {format: 'hls'} : {}),
    }];
  },
});
})();
