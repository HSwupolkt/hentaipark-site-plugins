(function () {
'use strict';

// XChina（xchina.co）：视频列表与详情均为服务端 HTML。
// 列表卡片带 data-poster / data-hls；详情播放器为 new VideoPlayer(... {src: '...'})。
const BASE = 'https://xchina.co';
const UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
const FEEDS = [
  {key: 'latest', label: '最新', path: '/'},
  {key: 'videos', label: '成人影片', path: '/videos.html'},
  {key: 'trend', label: '热门趋势', path: '/trend.html'},
  {key: 'amateur', label: '全部自拍', path: '/amateurs.html'},
  {key: 'censored', label: '有码AV', path: '/videos/series-6395aba3deb74.html'},
  {key: 'uncensored', label: '无码AV', path: '/videos/series-6395ab7fee104.html'},
  {key: 'madou', label: '麻豆传媒', path: '/videos/series-5f904550b8fcc.html'},
  {key: 'tangxin', label: '糖心Vlog', path: '/videos/series-61014080dbfde.html'},
  {key: 'tianmei', label: '天美传媒', path: '/videos/series-60153c49058ce.html'},
  {key: 'jingdong', label: '精东影业', path: '/videos/series-60126bcfb97fa.html'},
  {key: 'xiangjiao', label: '香蕉视频', path: '/videos/series-65e5f74e4605c.html'},
  {key: 'xingba', label: '杏吧原版', path: '/videos/series-6072997559b46.html'},
  {key: 'pans', label: 'PANS视频', path: '/videos/series-63963186ae145.html'},
  {key: 'avtalk', label: 'AV解说', path: '/videos/series-6608638e5fcf7.html'},
  {key: 'hotdance', label: '热舞', path: '/videos/series-64edbeccedb2e.html'},
  {key: 'china51', label: '51吃瓜', path: '/videos/series-671dd88d06dd3.html'},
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
function cardOf(link) {
  const href = String(link.getAttribute('href') || '');
  const m = /^\/video\/id-(\d+)\.html/.exec(href);
  if (!m) return null;
  const id = m[1];
  const title = String(link.getAttribute('title') || link.getAttribute('data-title') || textOf(link)).trim();
  if (!title) return null;
  const box = link.closest('.item, .video-item, li, article, div') || link.parentElement;
  const preview = box ? box.querySelector('.preview-container, [data-poster]') : null;
  const img = box ? box.querySelector('img') : null;
  const cover = (preview && (preview.getAttribute('data-poster') || preview.getAttribute('data-src'))) ||
    (img && (img.getAttribute('data-src') || img.getAttribute('src'))) || '';
  const duration = textOf(box && box.querySelector('.duration, .video-duration, .time'));
  return {
    id,
    title,
    subtitle: duration,
    cover: abs(cover),
    coverAspect: 0.71,
    mediaKind: 'video',
    url: BASE + '/video/id-' + id + '.html',
  };
}
function cardsOf(doc) {
  const out = [];
  const seen = new Set();
  doc.querySelectorAll('a[href^="/video/id-"]').forEach(link => {
    const item = cardOf(link);
    if (!item || seen.has(item.id)) return;
    seen.add(item.id);
    out.push(item);
  });
  return out;
}
function hasNext(doc, page, items) {
  if (doc.querySelector('a[rel="next"], .pagination a[href*="page="], .pager a[href*="page="]')) return true;
  return items.length >= 20;
}
function mediaOf(html) {
  let m = /new\s+VideoPlayer\s*\(\s*['"]video_player['"]\s*,\s*\{([\s\S]*?)\}\s*\)/.exec(html);
  if (m) {
    const src = /(?:src|url|videoUrl)\s*:\s*['"]([^'"]+)['"]/.exec(m[1]);
    if (src) return src[1];
  }
  m = /(?:src|url|videoUrl|data-hls)\s*[:=]\s*['"]([^'"]*(?:m3u8|playhls|\.mp4)[^'"]*)['"]/i.exec(html);
  if (m) return m[1];
  m = /https?:\/\/[^"'<>\\\s]+(?:\.m3u8|m3u8\.php)[^"'<>\\\s]*/i.exec(html);
  return m ? m[0].replace(/\\\//g, '/') : '';
}
function blockedPage(html) {
  const text = String(html || '');
  return /Access from your IP address has been denied|Access denied|Just a moment|cf-chl|Cloudflare Ray ID|验证您是人类|安全验证|人机验证|请求被禁止访问/i.test(text) ||
    (/<title>[^<]*(?:Cloudflare|Attention Required|Just a moment)/i.test(text));
}
async function getHtml(app, path) {
  let lastError = null;
  let sawBlock = false;
  for (let attempt = 0; attempt < 3; attempt++) {
    for (const mode of (attempt === 0 ? ['native'] : ['native', 'browser'])) {
      try {
        const html = await app.http.text(BASE + path, {
          timeout: 25000,
          mode,
          headers: {'User-Agent': UA, Referer: BASE + '/', Accept: 'text/html,application/xhtml+xml'},
        });
        if (html && html.length > 80 && !blockedPage(html)) return html;
        if (html && blockedPage(html)) sawBlock = true;
      } catch (error) {
        lastError = error;
        if (error && error.code === 'NOT_FOUND') throw Park.error('NOT_FOUND', '视频不存在或已下架');
        if (error && /CLOUDFLARE|CONFIRM_REQUIRED/i.test(String(error.code || ''))) sawBlock = true;
      }
    }
    if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 800));
  }
  if (sawBlock) throw Park.error('CLOUDFLARE', '站点拒绝了当前网络访问，请更换网络或在应用内完成验证后重试', {url: BASE + path});
  if (lastError && lastError.code === 'NOT_FOUND') throw Park.error('NOT_FOUND', '视频不存在或已下架');
  throw Park.error('NETWORK', '网络连接失败，请稍后重试');
}
function parseDetail(html, id) {
  const doc = Park.html.parse(html);
  const h1 = doc.querySelector('h1');
  const metaTitle = doc.querySelector('meta[property="og:title"]');
  let title = textOf(h1) || (metaTitle ? String(metaTitle.getAttribute('content') || '').trim() : '');
  title = title.replace(/\s*[-|]\s*XChina.*$/i, '').trim() || id;
  const metaCover = doc.querySelector('meta[property="og:image"]');
  const preview = doc.querySelector('.preview-container[data-poster], [data-poster]');
  const cover = (metaCover && metaCover.getAttribute('content')) ||
    (preview && preview.getAttribute('data-poster')) || '';
  const metaDesc = doc.querySelector('meta[name="description"], meta[property="og:description"]');
  const description = metaDesc ? String(metaDesc.getAttribute('content') || '').trim() : '';
  const tags = [];
  doc.querySelectorAll('a[href^="/tag/"], a[href^="/tags/"]').forEach(a => {
    const name = textOf(a);
    if (name && !tags.includes(name)) tags.push(name);
  });
  return {doc, title, cover: abs(cover), description, tags};
}

Park.register({
  key: 'xchina',
  name: 'XChina',
  version: '0.2.0',
  minAppVersion: '0.13.3',
  apiVersion: 2,
  type: 'video',
  category: 'adult',
  color: '#D81B60',
  language: 'zh',
  homepage: BASE,
  description: 'XChina 视频：按原站顶栏与片商分类浏览，支持搜索、详情和浏览器 HLS 播放',
  domains: ['xchina.co', 'www.xchina.co'],
  linkPatterns: ['xchina\\.co/video/id-(\\d+)\\.html'],
  idPattern: '^(\\d+)$',
  idExample: '6875127676664',
  imageHeaders: {Referer: BASE + '/', 'User-Agent': UA},
  network: {
    mode: 'auto',
    vpnHint: true,
    headers: {'User-Agent': UA, Referer: BASE + '/', 'Accept-Language': 'zh-CN,zh;q=0.9'},
  },
  media: {mode: 'browser', scope: 'session', origin: BASE},
  defaultFeed: 'latest',
  feeds: FEEDS.map(feed => ({key: feed.key, label: feed.label})),
  searchHint: '搜索视频标题、模特或标签',

  async feed(key, request = {}) {
    const feed = FEEDS.find(row => row.key === key) || FEEDS[0];
    const page = pageOf(request.page);
    let path = feed.path;
    if (page > 1) path += (path.includes('?') ? '&' : '?') + 'page=' + page;
    const doc = Park.html.parse(await getHtml(this, path));
    const items = cardsOf(doc);
    const next = items.length > 0 && hasNext(doc, page, items);
    return {items, page, hasNext: next, ...(next ? {cursor: String(page + 1)} : {})};
  },

  async search(request = {}) {
    const keyword = String(request.keyword || '').trim();
    const page = pageOf(request.page);
    if (!keyword) return {items: [], page: 1, hasNext: false};
    let path = '/search/keyword-' + encodeURIComponent(keyword) + '.html';
    if (page > 1) path += '?page=' + page;
    const doc = Park.html.parse(await getHtml(this, path));
    const items = cardsOf(doc);
    const next = items.length > 0 && hasNext(doc, page, items);
    return {items, page, hasNext: next, ...(next ? {cursor: String(page + 1)} : {})};
  },

  async detail(id) {
    const value = String(id || '').trim();
    if (!/^\d+$/.test(value)) throw Park.error('NOT_FOUND', '视频不存在或已下架');
    const html = await getHtml(this, '/video/id-' + value + '.html');
    const data = parseDetail(html, value);
    return {
      id: value,
      title: data.title,
      subtitle: 'XChina',
      cover: data.cover,
      coverAspect: 1.33,
      mediaKind: 'video',
      language: 'zh',
      description: data.description,
      url: BASE + '/video/id-' + value + '.html',
      tags: data.tags.length
        ? [{namespace: 'tag', label: '标签', tags: data.tags.slice(0, 20).map(name => ({name, keyword: name}))}]
        : [],
      singleChapterId: '_',
    };
  },

  async videos(id) {
    const value = String(id || '').trim();
    if (!/^\d+$/.test(value)) throw Park.error('NOT_FOUND', '视频不存在或已下架');
    const html = await getHtml(this, '/video/id-' + value + '.html');
    const url = mediaOf(html);
    if (!url || !/^https:\/\//i.test(url)) throw Park.error('UNSUPPORTED', '该视频没有可用的直链播放地址');
    const format = /\.m3u8(?:$|\?)|\/m3u8\.php|playhls/i.test(url) ? 'hls' : undefined;
    return [{
      url,
      label: '原画',
      preferred: true,
      ...(format ? {format} : {}),
    }];
  },
});
})();
