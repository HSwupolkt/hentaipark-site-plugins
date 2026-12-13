(function () {
'use strict';

// 海角网（hjw01.com）：WordPress 图文社区。
// 列表 /archives/<id>/，正文在 .text.text-content，按段落 / 图片顺序排版；
// 图片懒加载属性 z-image-loader-url（可能带反引号），加载需要站点 Referer。
const SITE = 'https://accept.ilcocphg.cc';
const BASE = SITE;
const HOSTS = [SITE, 'https://bill.ilcocphg.cc', 'https://butter.ilcocphg.cc', 'https://haijiaowang.com', 'https://www.hjw01.com', 'https://hjw01.com', 'https://hjwang47.com', 'https://hjwang48.com'];
const SITE_HOST_SUFFIXES = ['ilcocphg.cc', 'zduyxlivs.cc', 'haijiaowang.com', 'hjw01.com', 'hjwang47.com', 'hjwang48.com'];
const IMG_KEY = 'f5d965df75336270';
const IMG_IV = '97b60394abc2fbe1';
let activeHost = SITE;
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
  const raw = String(value || '').trim().replace(/^`+|`+$/g, '').replace(/&amp;/g, '&');
  if (!raw || /^(?:data:|javascript:|blob:|about:)/i.test(raw)) return '';
  if (/(?:^|\/)(?:blank|spacer|placeholder|loading|load)\.(?:gif|png|svg)(?:$|[?#])/i.test(raw)) return '';
  let url;
  try { url = new URL(raw, (activeHost || BASE) + '/'); } catch (_) { return ''; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return '';
  if (/^(?:localhost|127\.|0\.0\.0\.0|\[::1\])$/i.test(url.hostname)) return '';
  try {
    const active = new URL(activeHost || BASE);
    const isSite = SITE_HOST_SUFFIXES.some(suffix => url.hostname === suffix || url.hostname.endsWith('.' + suffix));
    if (isSite && url.hostname !== active.hostname) {
      url.protocol = 'https:';
      url.hostname = active.hostname;
      url.port = '';
    }
  } catch (_) {}
  return url.href;
}
function imageOf(node) {
  if (!node) return '';
  const nodes = node.tagName && node.tagName.toLowerCase() === 'img' ? [node] : Array.from(node.querySelectorAll('img'));
  for (const img of nodes) {
    for (const name of ['z-image-loader-url', 'data-src', 'data-original', 'data-lazy-src', 'data-echo', 'src']) {
      const src = img.getAttribute(name);
      if (!src || /^(?:data:|javascript:|blob:)/i.test(String(src).trim())) continue;
      if (/avatar|icon|logo|placeholder|emoji/i.test(src)) continue;
      const url = abs(src);
      if (url) return url;
    }
  }
  return '';
}
function pageOf(value) {
  return Math.max(1, Math.floor(Number(value) || 1));
}
function cardOf(row) {
  const link = row.querySelector('a[href*="/archives/"]');
  if (!link) return null;
  const m = /(?:^|\/)archives\/(\d+)\//.exec(String(link.getAttribute('href') || ''));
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
    url: (activeHost || BASE) + '/archives/' + m[1] + '/',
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
    doc.querySelectorAll('a[href*="/archives/"]').forEach(link => {
      const m = /(?:^|\/)archives\/(\d+)\//.exec(String(link.getAttribute('href') || ''));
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
function parsePlayer(node) {
  const raw = node.getAttribute('data-config') || '';
  let data = {};
  try { data = JSON.parse(raw); } catch (_) {}
  const video = data && data.video || {};
  let url = String(video.url || data.url || '').trim().replace(/&amp;/g, '&');
  if (url.startsWith('//')) url = 'https:' + url;
  else if (url.startsWith('/')) url = (activeHost || BASE) + url;
  else if (/^http:\/\//i.test(url)) url = url.replace(/^http:/i, 'https:');
  const type = String(video.type || '').toLowerCase();
  const format = type === 'hls' || /\.m3u8(?:$|\?)/i.test(url) ? 'hls' : (/\.mp4(?:$|\?)/i.test(url) ? 'mp4' : '');
  const preview = abs(video.pic || video.poster || data.pic || data.poster || node.getAttribute('data-poster') || node.getAttribute('poster') || '');
  return {id: String(node.getAttribute('data-video_id') || '').trim(), url, format, preview};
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
      if (typeof child.matches === 'function' && child.matches('.videoplayer, [data-video_id][data-config]')) {
        const player = parsePlayer(child);
        let id = player.id || ('v' + blocks.filter(row => row.type === 'video').length);
        if (blocks.some(row => row.type === 'video' && row.id === id)) id += '_' + Date.now();
        if (player.url) videoSources.set(String(workId || '') + ':' + id, player.url);
        blocks.push({type: 'video', id, ...(player.preview ? {preview: player.preview} : {})});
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
  version: '0.2.10',
  minAppVersion: '0.13.3',
  apiVersion: 2,
  type: 'article',
  category: 'feed',
  color: '#FF7043',
  language: 'zh',
  homepage: SITE,
  description: '海角网：吃瓜帖子社区，按原站侧栏分类浏览，支持搜索、图文正文与视频帖子播放',
  domains: ['ilcocphg.cc', 'zduyxlivs.cc', 'haijiaowang.com', 'hjw01.com', 'hjwang47.com', 'hjwang48.com', 'tukqxb.cn', 'gyezbp.cn', 'ohjzmm.cn'],
  linkPatterns: ['(?:ilcocphg\\.cc|zduyxlivs\\.cc|haijiaowang\\.com|(?:www\\.)?hjw01\\.com|hjwang\\d+\\.com)/archives/(\\d+)/'],
  idPattern: '^(\\d+)$',
  idExample: '197333',
  imageHeaders: {Referer: SITE + '/', 'User-Agent': UA},
  imageDecrypt: {type: 'aes-cbc', key: IMG_KEY, iv: IMG_IV},
  media: {mode: 'native', scope: 'session', origin: SITE, referrerDomains: ['ilcocphg.cc', 'zduyxlivs.cc', 'haijiaowang.com', 'hjw01.com', 'hjwang47.com', 'hjwang48.com', 'ohjzmm.cn']},
  network: {
    mode: 'auto',
    vpnHint: true,
    headers: {'User-Agent': UA, Referer: BASE + '/', 'Accept-Language': 'zh-CN,zh;q=0.9'},
  },
  defaultFeed: 'home',
  settings: [{
    key: 'mirror',
    label: '访问线路',
    type: 'select',
    default: 'auto',
    values: [{value: 'auto', label: '自动选择'}].concat(HOSTS.map(host => ({value: host, label: host.replace('https://', '')}))),
  }],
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
      url: (activeHost || BASE) + '/archives/' + value + '/',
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
      headers: {Referer: (activeHost || BASE) + '/', 'User-Agent': UA},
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
      headers: {Referer: (activeHost || BASE) + '/', 'User-Agent': UA},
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


function confirmError(error, home) {
  if (error && error.code === 'CONFIRM_REQUIRED') {
    return Park.error('CLOUDFLARE', '站点验证暂未完成', {url: home || ''});
  }
  return null;
}
function canSwitch(error) {
  if (!error) return false;
  if (['NETWORK', 'TIMEOUT', 'CONNECT_TIMEOUT', 'RECEIVE_TIMEOUT', 'SEND_TIMEOUT', 'DNS', 'CONNECTION', 'RESPONSE_STREAM'].includes(String(error.code || ''))) return true;
  return String(error.code || '') === 'HTTP' && ([403, 410, 429, 466].includes(Number(error.status)) || Number(error.status) >= 500);
}
function isDetailPath(path) {
  return /(?:\/v\/|\/video\/|\/voddetail|\/vodplay|\/play\/|\/detail\/|\/artdetail-|\/archives\/(?!category)[^/?#]+|\/videos\/[^/?#]+)/.test(String(path || ''));
}
function httpStatusError(error, home, path) {
  if (!error || String(error.code || '') !== 'HTTP') return null;
  const status = Number(error.status);
  if (status === 410) {
    if (isDetailPath(path)) return Park.error('NOT_FOUND', '内容已下架（HTTP 410）');
    return Park.error('NETWORK', '分类页已失效（HTTP 410），请切换线路或稍后重试');
  }
  if (status === 403 || status === 466) return Park.error('CLOUDFLARE', '站点拒绝访问（HTTP 403），请在应用内完成验证后重试', {url: home || ''});
  return null;
}
function mirrorOrder(app) {
  const preferred = app && app.config ? String(app.config.mirror || app.config.domain || '') : '';
  if (preferred && preferred !== 'auto') return HOSTS.includes(preferred) ? [preferred] : [HOSTS[0]];
  const saved = app && app.store && typeof app.store.get === 'function' ? String(app.store.get('hjw01:mirror', '') || '') : '';
  const list = [];
  for (const host of [saved, HOSTS[0]].concat(HOSTS)) {
    if (HOSTS.includes(host) && list.indexOf(host) < 0) list.push(host);
  }
  return list.length ? list : HOSTS.slice();
}

function redirectTargetOf(html) {
  const text = String(html || '');
  if (!/加载中|window\.location/i.test(text)) return '';
  const anchor = /<a[^>]+href=["']([^"']+)["'][^>]*>\s*加载中/i.exec(text);
  if (anchor) return anchor[1].replace(/&amp;/g, '&');
  const script = /window\.location(?:\.replace)?\s*(?:\(|=)\s*["']([^"']+)["']/i.exec(text);
  return script ? script[1].replace(/&amp;/g, '&') : '';
}
async function getHtml(app, path) {
  let lastError = null;
  for (const host of mirrorOrder(app)) {
    try {
      let html = await app.http.text(host + path, {
        timeout: 20000,
        headers: {'User-Agent': UA, Referer: host + '/', Accept: 'text/html,application/xhtml+xml'},
      });
      if (!html || html.length < 80) throw Park.error('PARSE', '站点返回内容为空');
      const redirect = redirectTargetOf(html);
      let finalHost = host;
      if (redirect && redirect !== host + path) {
        const target = new URL(redirect, host + path).toString();
        html = await app.http.text(target, {
          timeout: 20000,
          headers: {'User-Agent': UA, Referer: new URL(target).origin + '/', Accept: 'text/html,application/xhtml+xml'},
        });
        if (!html || html.length < 80) throw Park.error('PARSE', '站点返回内容为空');
        // 跳转后的新域名才是后续列表、详情和封面的真实来源。
        try { finalHost = new URL(target).origin; } catch (_) {}
      }
      if (/upstream connect error|请求被禁止访问|Access denied/i.test(html.slice(0, 2000))) throw Park.error('NETWORK', '站点暂时无法访问');
      if (/Just a moment|cf-chl|Attention Required|验证您是人类|安全验证|人机验证|_cf_chl_opt/i.test(html.slice(0, 65536))) {
        throw Park.error('CLOUDFLARE', '站点要求人机验证', {url: host + '/'});
      }
      activeHost = finalHost;
      if (app.store && typeof app.store.set === 'function') app.store.set('hjw01:mirror', host);
      return html;
    } catch (error) {
      const confirmed = confirmError(error, HOSTS[0]);
      if (confirmed) throw confirmed;
      lastError = error;
      if (error && error.code === 'NOT_FOUND') continue;
      if (!canSwitch(error)) throw error;
    }
  }
  const statusMapped = httpStatusError(lastError, HOSTS[0], path);
  if (statusMapped) throw statusMapped;
  if (lastError && lastError.code === 'NOT_FOUND') throw Park.error('NOT_FOUND', '帖子不存在或已下架');
  throw Park.error('NETWORK', '网络连接失败，请稍后重试');
}
})();
