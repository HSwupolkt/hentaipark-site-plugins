(function () {
'use strict';

// 海角网（hjw01.com）：WordPress 图文社区。
// 列表 /archives/<id>/，正文在 .text.text-content，按段落 / 图片顺序排版；
// 图片懒加载属性 z-image-loader-url（可能带反引号），加载需要站点 Referer。
const BASE = 'https://www.hjw01.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const videoSources = new Map();
const FEEDS = [
  {key: 'home', label: '海角首页', path: '/'},
  {key: 'hot', label: '海角热门', path: '/order/hot/'},
  {key: 'today', label: '今日更新', path: '/order/today/'},
  {key: 'hjyc', label: '海角原创', path: '/category/hjyc/'},
  {key: 'hjll', label: '海角乱伦', path: '/category/hjll/'},
  {key: 'hjcg', label: '热门吃瓜', path: '/category/hjcg/'},
  {key: 'hjwh', label: '网黄精品', path: '/category/hjwh/'},
  {key: 'ai', label: 'AI短剧', path: '/category/hjaidj/'},
  {key: 'lmyq', label: '绿帽淫妻', path: '/category/lmyq/'},
];

function textOf(node) {
  return node ? String(Park.html.text(node) || '').replace(/\s+/g, ' ').trim() : '';
}
function abs(value) {
  let s = String(value || '').trim().replace(/^`|`$/g, '');
  if (!s) return '';
  if (s.startsWith('//')) return 'https:' + s;
  if (/^https?:\/\//i.test(s)) return s;
  return BASE + (s.charAt(0) === '/' ? s : '/' + s);
}
function imageOf(node) {
  const img = node && (node.tagName && node.tagName.toLowerCase() === 'img' ? node : node.querySelector('img'));
  if (!img) return '';
  const src = img.getAttribute('z-image-loader-url') || img.getAttribute('data-src') ||
    img.getAttribute('data-original') || img.getAttribute('src') || '';
  if (!src || /^data:/i.test(src) || /avatar|icon|logo|placeholder/i.test(src)) return '';
  return abs(src);
}
function pageOf(value) {
  return Math.max(1, Math.floor(Number(value) || 1));
}
function cardOf(row) {
  const link = row.querySelector('a[href^="/archives/"]');
  if (!link) return null;
  const m = /^\/archives\/(\d+)\//.exec(String(link.getAttribute('href') || ''));
  if (!m) return null;
  const title = String(link.getAttribute('title') || textOf(row.querySelector('.xqbj-list-rows-image-title, h3, h2')) || textOf(link)).trim();
  if (!title || title.includes('倒计时') && title.includes('充值')) return null;
  return {
    id: m[1],
    title,
    subtitle: textOf(row.querySelector('.xqbj-list-rows-bottom-tags-text, .time, .date')),
    cover: imageOf(row.querySelector('.xqbj-list-rows-image-group-item') || row),
    coverAspect: 0.75,
    mediaKind: 'article',
    url: BASE + '/archives/' + m[1] + '/',
  };
}
function cardsOf(doc) {
  const out = [];
  const seen = new Set();
  doc.querySelectorAll('.xqbj-list-rows').forEach(row => {
    const item = cardOf(row);
    if (!item || seen.has(item.id)) return;
    seen.add(item.id);
    out.push(item);
  });
  if (!out.length) {
    doc.querySelectorAll('a[href^="/archives/"]').forEach(link => {
      const m = /^\/archives\/(\d+)\//.exec(String(link.getAttribute('href') || ''));
      if (!m || seen.has(m[1])) return;
      const box = link.closest('.xqbj-list-rows, article, li, div') || link.parentElement;
      const item = cardOf(box);
      if (item) { seen.add(item.id); out.push(item); }
    });
  }
  return out;
}
function hasNextPage(doc, page) {
  return Array.from(doc.querySelectorAll('a')).some(a => {
    const href = String(a.getAttribute('href') || '');
    return /\/page\/\d+\/?/.test(href) && (textOf(a) === '下一页' || /next/i.test(String(a.getAttribute('rel') || '')));
  });
}
function pagePath(feed, page) {
  if (page <= 1) return feed.path;
  const base = feed.path.endsWith('/') ? feed.path.slice(0, -1) : feed.path;
  return base + '/page/' + page + '/';
}
function contentBlocks(doc, workId) {
  const root = doc.querySelector('.text.text-content');
  if (!root) return {blocks: [], text: ''};
  const blocks = [];
  const seen = new Set();
  let text = '';
  const pushText = value => {
    const s = String(value || '').replace(/\s+/g, ' ').trim();
    if (!s || s === '楼主：' || /^发帖时间[:：]/.test(s)) return;
    if (blocks.length && blocks[blocks.length - 1].type === 'text' && blocks[blocks.length - 1].text === s) return;
    blocks.push({type: 'text', text: s});
    text += (text ? '\n\n' : '') + s;
  };
  const walk = node => {
    for (const child of Array.from(node.children || [])) {
      const tag = child.tagName ? child.tagName.toLowerCase() : '';
      if (tag === 'p') { pushText(textOf(child)); continue; }
      if (tag === 'img') {
        const src = imageOf(child);
        if (src && !seen.has(src)) { seen.add(src); blocks.push({type: 'image', url: src}); }
        continue;
      }
      if (tag === 'video') {
        const src = abs(child.getAttribute('src') || child.getAttribute('data-src') || (child.querySelector('source') && (child.querySelector('source').getAttribute('src') || child.querySelector('source').getAttribute('data-src'))) || '');
        if (src) {
          const videoId = 'v' + blocks.filter(row => row.type === 'video').length;
          videoSources.set(String(workId || '') + ':' + videoId, src);
          blocks.push({type: 'video', id: videoId});
        }
        continue;
      }
      if (tag === 'source') continue;
      if (tag === 'div' && /defaultimg|image|img/i.test(String(child.getAttribute('class') || '') + String(child.getAttribute('id') || ''))) {
        const src = imageOf(child);
        if (src && !seen.has(src)) { seen.add(src); blocks.push({type: 'image', url: src}); }
        continue;
      }
      if (tag === 'br') continue;
      const nestedText = textOf(child);
      if (child.children && child.children.length) {
        const before = blocks.length;
        walk(child);
        if (blocks.length === before && nestedText) pushText(nestedText);
      } else if (nestedText) {
        pushText(nestedText);
      }
    }
  };
  walk(root);
  return {blocks, text};
}

Park.register({
  key: 'hjw01',
  name: '海角网',
  version: '0.2.0',
  minAppVersion: '0.13.3',
  apiVersion: 2,
  type: 'article',
  category: 'feed',
  color: '#FF7043',
  language: 'zh',
  homepage: BASE,
  description: '海角网：吃瓜帖子社区，按原站侧栏分类浏览，支持搜索、图文正文与视频帖子播放',
  domains: ['hjw01.com', 'www.hjw01.com'],
  linkPatterns: ['hjw01\\.com/archives/(\\d+)/'],
  idPattern: '^(\\d+)$',
  idExample: '197333',
  imageHeaders: {Referer: BASE + '/', 'User-Agent': UA},
  imageNetwork: {mode: 'browser', origin: BASE, domains: ['gyezbp.cn']},
  media: {mode: 'browser', scope: 'session', origin: BASE},
  network: {
    mode: 'auto',
    vpnHint: true,
    headers: {'User-Agent': UA, Referer: BASE + '/', 'Accept-Language': 'zh-CN,zh;q=0.9'},
  },
  defaultFeed: 'home',
  feeds: FEEDS.map(feed => ({key: feed.key, label: feed.label})),
  searchHint: '搜索帖子标题、标签或作者',

  async feed(key, request = {}) {
    const feed = FEEDS.find(row => row.key === key) || FEEDS[0];
    const page = pageOf(request.page);
    const path = await resolveFeedPath(this, feed);
    const html = await getHtml(this, pagePath({...feed, path}, page));
    const doc = Park.html.parse(html);
    const items = cardsOf(doc);
    const next = items.length > 0 && (hasNextPage(doc, page) || items.length >= 20);
    return {items, page, hasNext: next, ...(next ? {cursor: String(page + 1)} : {})};
  },

  async search(request = {}) {
    const keyword = String(request.keyword || '').trim();
    const page = pageOf(request.page);
    if (!keyword) return {items: [], page: 1, hasNext: false};
    let path = '/search/' + encodeURIComponent(keyword) + '/';
    if (page > 1) path += 'page/' + page + '/';
    const doc = Park.html.parse(await getHtml(this, path));
    const items = cardsOf(doc);
    const next = items.length > 0 && (hasNextPage(doc, page) || items.length >= 20);
    return {items, page, hasNext: next, ...(next ? {cursor: String(page + 1)} : {})};
  },

  async detail(id) {
    const value = String(id || '').trim();
    if (!/^\d+$/.test(value)) throw Park.error('NOT_FOUND', '帖子不存在或已下架');
    const html = await getHtml(this, '/archives/' + value + '/');
    const doc = Park.html.parse(html);
    const h1 = doc.querySelector('h1.novel-title, h1');
    const metaTitle = doc.querySelector('meta[property="og:title"]');
    let title = textOf(h1) || (metaTitle ? String(metaTitle.getAttribute('content') || '').trim() : '');
    title = title.replace(/\s*\|\s*海角网\s*$/i, '').trim();
    if (!title) throw Park.error('NOT_FOUND', '帖子不存在或已下架');
    const content = contentBlocks(doc, value);
    const firstImage = content.blocks.find(block => block.type === 'image');
    const dateNode = doc.querySelector('.detail-info-desc span');
    const dateText = textOf(dateNode);
    const dateMatch = /(\d{4}-\d{1,2}-\d{1,2})/.exec(dateText);
    const tags = [];
    doc.querySelectorAll('.tags-group2 a').forEach(a => {
      const name = textOf(a);
      if (name && !tags.includes(name)) tags.push(name);
    });
    let description = content.text;
    if (!description) {
      const metaDesc = doc.querySelector('meta[name="description"], meta[property="og:description"]');
      description = metaDesc ? String(metaDesc.getAttribute('content') || '').trim() : '';
    }
    return {
      id: value,
      title,
      subtitle: tags[0] || '海角网',
      cover: firstImage ? firstImage.url : '',
      coverAspect: 0.75,
      mediaKind: 'article',
      language: 'zh',
      description,
      url: BASE + '/archives/' + value + '/',
      ...(dateMatch ? {publishedAt: dateMatch[1]} : {}),
      tags: tags.length
        ? [{namespace: 'tag', label: '标签', tags: tags.slice(0, 20).map(name => ({name, keyword: name}))}]
        : [],
      content: content.blocks,
    };
  },

  async chapter(id, chapterId) {
    const value = String(id || '').trim();
    if (!/^\d+$/.test(value)) throw Park.error('NOT_FOUND', '帖子不存在或已下架');
    const html = await getHtml(this, '/archives/' + value + '/');
    const doc = Park.html.parse(html);
    const content = contentBlocks(doc, value);
    const images = content.blocks.filter(block => block.type === 'image').map(block => ({
      url: block.url,
      headers: {Referer: BASE + '/', 'User-Agent': UA},
    }));
    if (!images.length) throw Park.error('UNSUPPORTED', '该帖子没有可读取的图片');
    return {pages: images};
  },

  async videos(id, videoId) {
    const value = String(id || '').trim();
    const key = value + ':' + String(videoId || '');
    let url = videoSources.get(key) || '';
    if (!url) {
      const html = await getHtml(this, '/archives/' + value + '/');
      const doc = Park.html.parse(html);
      contentBlocks(doc, value);
      url = videoSources.get(key) || '';
    }
    if (!url) throw Park.error('UNSUPPORTED', '该帖子没有可播放的视频');
    return [{
      url,
      label: '原画',
      preferred: true,
      ...(/\.m3u8(?:$|\?)/i.test(url) ? {format: 'hls'} : {}),
    }];
  },
});

async function resolveFeedPath(app, feed) {
  if (feed.path) return feed.path;
  const cacheKey = 'hjw01-nav-' + feed.key;
  const cached = app.store.get(cacheKey, null);
  if (cached && cached.path && Date.now() - Number(cached.time || 0) < 30 * 60 * 1000) return cached.path;
  try {
    const html = await getHtml(app, '/');
    const doc = Park.html.parse(html);
    let found = '';
    doc.querySelectorAll('a[href]').forEach(a => {
      if (found) return;
      const label = textOf(a).replace(/\s*\d+\s*$/, '');
      const href = String(a.getAttribute('href') || '');
      if (label === feed.label && /^\/category\//.test(href)) found = href.endsWith('/') ? href : href + '/';
    });
    if (found) {
      app.store.set(cacheKey, {path: found, time: Date.now()});
      return found;
    }
  } catch (_) {}
  return feed.fallback || '/';
}

async function getHtml(app, path) {
  let html;
  try {
    html = await app.http.text(BASE + path, {
      timeout: 20000,
      headers: {'User-Agent': UA, Referer: BASE + '/', Accept: 'text/html,application/xhtml+xml'},
    });
  } catch (error) {
    if (error && error.code === 'NOT_FOUND') throw Park.error('NOT_FOUND', '帖子不存在或已下架');
    throw Park.error('NETWORK', '网络连接失败，请稍后重试');
  }
  if (!html || html.length < 80) throw Park.error('PARSE', '站点返回内容为空');
  return html;
}
})();
