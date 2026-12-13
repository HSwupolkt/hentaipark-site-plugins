(function () {
'use strict';

// 18J.TV：MacCMS 风格视频站。
// 首页 /、分类 /show/<id>/by/time/、分页 /show/<id>/by/time/page/<n>/；搜索 /s/?wd=<词>；详情 /v/<id>/、播放 /v/<id>-<sid>-<nid>/。
const BASE = 'https://18j.tv';
const MIRRORS = ['https://18j.tv', 'https://www.18j.tv'];
let activeHost = BASE;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const FEEDS = [
  {key: 'new', label: '最近更新', path: '/'},
  {key: 'cn', label: '国产热播', path: '/show/1/by/time/'},
  {key: 'jp', label: '日韩热播', path: '/show/2/by/time/'},
  {key: 'us', label: '欧美热播', path: '/show/3/by/time/'},
  {key: 'ethics', label: '伦理热播', path: '/show/4/by/time/'},
  {key: 'anime', label: '动漫热播', path: '/show/16/by/time/'},
  {key: 'other', label: '另类热播', path: '/show/39/by/time/'},
];

function textOf(node) {
  return node ? String(Park.html.text(node) || '').replace(/\s+/g, ' ').trim() : '';
}
function abs(value) {
  let s = String(value || '').trim().replace(/&amp;/g, '&');
  if (!s) return '';
  if (s.startsWith('//')) s = 'https:' + s;
  if (/^http:\/\//i.test(s)) s = s.replace(/^http:/i, 'https:');
  if (/^https:\/\//i.test(s)) {
    try { return new URL(s).toString(); } catch (_) { return s; }
  }
  let url = (activeHost || BASE) + (s.charAt(0) === '/' ? s : '/' + s);
  try { url = new URL(url).toString(); } catch (_) {}
  return url;
}
function imageUrl(value) {
  const raw = String(value || '').trim().replace(/^`+|`+$/g, '').replace(/&amp;/g, '&');
  if (!raw || /^(?:data:|javascript:|blob:|about:)/i.test(raw)) return '';
  if (/(?:^|\/)(?:blank|spacer|placeholder|loading|load)\.(?:gif|png|svg)(?:$|[?#])/i.test(raw)) return '';
  let url;
  try { url = new URL(raw, (activeHost || BASE) + '/'); } catch (_) { return ''; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return '';
  if (/^(?:localhost|127\.|0\.0\.0\.0|\[::1\])$/i.test(url.hostname)) return '';
  return url.href;
}
function imageOf(node) {
  if (!node) return '';
  const nodes = node.tagName && node.tagName.toLowerCase() === 'img' ? [node] : Array.from(node.querySelectorAll('img'));
  for (const img of nodes) {
    for (const name of ['z-image-loader-url', 'data-original', 'data-src', 'data-lazy-src', 'data-echo', 'src']) {
      const raw = img.getAttribute(name);
      if (!raw || /avatar|icon|logo|emoji/i.test(raw)) continue;
      const url = imageUrl(raw);
      if (url) return url;
    }
  }
  return '';
}
function pageOf(value) {
  return Math.max(1, Math.floor(Number(value) || 1));
}
function idOf(href) {
  let m = /\/v\/(\d+)(?:-\d+-\d+)?\/?/.exec(String(href || ''));
  if (m) return m[1];
  m = /\/voddetail\/(\d+)\/?/.exec(String(href || ''));
  return m ? m[1] : '';
}
function episodeOf(href) {
  const m = /\/v\/(\d+-\d+-\d+)\/?/.exec(String(href || ''));
  return m ? m[1] : '';
}
function cardOf(box, link) {
  const id = idOf(link && link.getAttribute('href'));
  if (!id) return null;
  const title = String((link && link.getAttribute('title')) || textOf(box.querySelector('.title, .dr-card__name, .vodlist_title a, .name, h3, h2')) || textOf(link)).trim();
  if (!title) return null;
  const cover = imageOf(box);
  return {
    id,
    title,
    subtitle: textOf(box.querySelector('.pic-tag-b, .vodlist_img span, .dr-card__rm, .pic-text, .duration')),
    cover,
    coverAspect: 1.33,
    mediaKind: 'video',
    url: (activeHost || BASE) + '/v/' + id + '/',
  };
}
function cardsOf(doc) {
  const out = [];
  const seen = new Set();
  const add = (box, link) => {
    if (!box || !link) return;
    const item = cardOf(box, link);
    if (!item || seen.has(item.id)) return;
    seen.add(item.id);
    out.push(item);
  };
  doc.querySelectorAll('div.box, li.dr-card, .vodlist_item, .public-list-box, .module-item, .stui-vodlist__box').forEach(box => {
    add(box, box.querySelector('a[href*="/v/"], a[href*="/voddetail/"]'));
  });
  if (!out.length) {
    doc.querySelectorAll('a[href*="/v/"], a[href*="/voddetail/"]').forEach(link => {
      add(link.closest('div,li,article') || link.parentElement, link);
    });
  }
  return out;
}
function nextPath(doc) {
  const a = doc.querySelector('a[aria-label="下一页"], a.next, .pagination a:last-child, .stui-page a:last-child');
  const href = a ? String(a.getAttribute('href') || '') : '';
  return href.startsWith('/') ? href : '';
}
function hasNext(doc, items) {
  return Boolean(nextPath(doc)) && items.length > 0;
}
function pagePath(feed, page) {
  if (page <= 1) return feed.path;
  if (feed.key === 'new') return '/page/' + page + '/';
  return feed.path.replace(/\/$/, '') + '/page/' + page + '/';
}
function parseJsonConfig(text) {
  const raw = String(text || '').trim();
  if (!raw) return null;
  try { return JSON.parse(raw.replace(/\\\//g, '/')); } catch (_) {}
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try { return JSON.parse(raw.slice(start, end + 1).replace(/\\\//g, '/')); } catch (_) {}
  }
  return null;
}
function objectAfter(text, key) {
  const source = String(text || '');
  const start = new RegExp('(?:var\\s+)?' + key + '\\s*=\\s*\\{').exec(source);
  if (!start) return '';
  let index = source.indexOf('{', start.index);
  if (index < 0) return '';
  let depth = 0;
  let quote = '';
  let escaped = false;
  for (let i = index; i < source.length; i++) {
    const ch = source.charAt(i);
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return source.slice(index, i + 1);
    }
  }
  return '';
}
function decodeMediaUrl(value, encrypt) {
  let url = String(value || '').trim().replace(/&amp;/g, '&').replace(/\\\//g, '/');
  if (!url) return '';
  if (Number(encrypt) > 0 && !/^https?:\/\//i.test(url)) {
    const attempts = [];
    try { attempts.push(decodeURIComponent(atob(url))); } catch (_) {}
    try { attempts.push(atob(url)); } catch (_) {}
    try { attempts.push(decodeURIComponent(url)); } catch (_) {}
    const hit = attempts.find(item => /^https?:\/\//i.test(String(item || '').trim()));
    if (hit) url = String(hit).trim();
  }
  if (url.startsWith('//')) url = 'https:' + url;
  if (/^http:\/\//i.test(url)) url = url.replace(/^http:/i, 'https:');
  if (!/^https:\/\//i.test(url)) return '';
  // 播放页、详情页、错误页不是媒体直链，不能交给 HLS 播放器。
  if (/\.html?(?:$|[?#])|\/(?:play|vodplay|v)\//i.test(url)) return '';
  return url;
}
function mediaOf(html) {
  const text = String(html || '');
  for (const key of ['player_aaaa', 'MacPlayerConfig']) {
    const raw = objectAfter(text, key);
    if (!raw) continue;
    try {
      const data = JSON.parse(raw.replace(/\\\//g, '/'));
      const value = data && (data.url || data.video || data.src);
      const url = decodeMediaUrl(value, data && data.encrypt);
      if (url) return url;
    } catch (_) {}
  }
  let m = /(?:const|let|var)\s+source\s*=\s*["']([^"']+)["']/.exec(text);
  if (m) {
    const url = decodeMediaUrl(m[1]);
    if (url) return url;
  }
  m = /https?:\\?\/\\?\/[^\s"'<>\\]+?(?:\.m3u8|m3u8\.php|\.mp4)[^\s"'<>\\]*/i.exec(text);
  return m ? decodeMediaUrl(m[0]) : '';
}
function formatOf(url) {
  const value = String(url || '').split('#')[0];
  if (/\.m3u8(?:$|[?#])|m3u8\.php/i.test(value)) return 'hls';
  if (/\.mp4(?:$|[?#])/i.test(value)) return 'mp4';
  return undefined;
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
  return String(error.code || '') === 'HTTP' && ([403, 410, 429].includes(Number(error.status)) || Number(error.status) >= 500);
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
  if (status === 403) return Park.error('CLOUDFLARE', '站点拒绝访问（HTTP 403），请在应用内完成验证后重试', {url: home || ''});
  return null;
}
function mirrorOrder(app) {
  const preferred = app && app.config ? String(app.config.mirror || app.config.domain || '') : '';
  if (preferred && preferred !== 'auto') return MIRRORS.includes(preferred) ? [preferred] : [MIRRORS[0]];
  const saved = app && app.store && typeof app.store.get === 'function' ? String(app.store.get('18j:mirror', '') || '') : '';
  const list = [];
  for (const host of [saved, MIRRORS[0]].concat(MIRRORS)) {
    if (MIRRORS.includes(host) && list.indexOf(host) < 0) list.push(host);
  }
  return list.length ? list : MIRRORS.slice();
}
async function getHtml(app, path) {
  let lastError = null;
  for (const host of mirrorOrder(app)) {
    try {
      const html = await app.http.text(host + path, {
        timeout: 20000,
        headers: {'User-Agent': UA, Referer: host + '/', Accept: 'text/html,application/xhtml+xml'},
      });
      if (!html || html.length < 80) throw Park.error('PARSE', '站点返回内容为空');
      if (/Just a moment|cf-chl|Attention Required|验证您是人类|安全验证|人机验证|_cf_chl_opt/i.test(html.slice(0, 65536))) {
        throw Park.error('CONFIRM_REQUIRED', '站点要求人机验证', {url: host + '/'});
      }
      if (/upstream connect error|请求被禁止访问|Access denied/i.test(html.slice(0, 2000))) throw Park.error('NETWORK', '站点暂时无法访问');
      activeHost = host;
      if (app.store && typeof app.store.set === 'function') app.store.set('18j:mirror', host);
      return html;
    } catch (error) {
      const confirmed = confirmError(error, BASE);
      if (confirmed) throw confirmed;
      lastError = error;
      if (!canSwitch(error)) throw error;
    }
  }
  const statusMapped = httpStatusError(lastError, BASE, path);
  if (statusMapped) throw statusMapped;
  if (lastError && lastError.code) throw lastError;
  throw Park.error('NETWORK', '网络连接失败，请稍后重试');
}
async function listOf(app, path) {
  const doc = Park.html.parse(await getHtml(app, path));
  const items = cardsOf(doc);
  const cursor = nextPath(doc);
  return {items, hasNext: Boolean(cursor) && items.length > 0, ...(cursor ? {cursor} : {})};
}

Park.register({
  key: '18j',
  name: '18J.TV',
  version: '0.2.6',
  minAppVersion: '0.13.3',
  apiVersion: 2,
  type: 'video',
  category: 'adult',
  color: '#E53935',
  language: 'zh',
  homepage: BASE,
  description: '18J.TV：国产、日韩、欧美、伦理、成人AI、动漫与另类分类，支持搜索、选集和原生 HLS 播放',
  domains: ['18j.tv', 'www.18j.tv'],
  linkPatterns: ['18j\\.tv/v/(\\d+)(?:-\\d+-\\d+)?/', '18j\\.tv/voddetail/(\\d+)/'],
  idPattern: '^(\\d+)$',
  idExample: '38205',
  imageHeaders: {Referer: BASE + '/', 'User-Agent': UA, Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'},
  network: {
    mode: 'auto',
    vpnHint: true,
    headers: {'User-Agent': UA, Referer: BASE + '/', 'Accept-Language': 'zh-CN,zh;q=0.9'},
  },
  // 直链 HLS 统一交给原生播放器，避免浏览器 HLS 对 HEVC/fMP4 编码不支持。
  media: {mode: 'native', scope: 'session', origin: BASE, referrerDomains: ['18j.tv', 'www.18j.tv']},
  defaultFeed: 'new',
  settings: [{
    key: 'mirror',
    label: '访问线路',
    type: 'select',
    default: 'auto',
    values: [{value: 'auto', label: '自动选择'}].concat(MIRRORS.map(host => ({value: host, label: host.replace('https://', '')}))),
  }],
  feeds: FEEDS.map(feed => ({key: feed.key, label: feed.label})),
  searchHint: '搜索视频标题、演员或标签；支持短剧多集',

  async feed(key, request = {}) {
    const feed = FEEDS.find(row => row.key === key) || FEEDS[0];
    if (request.cursor && String(request.cursor).startsWith('/')) return listOf(this, String(request.cursor));
    return listOf(this, pagePath(feed, pageOf(request.page)));
  },

  async search(request = {}) {
    const keyword = String(request.keyword || '').trim();
    if (!keyword) return {items: [], page: 1, hasNext: false};
    if (request.cursor && String(request.cursor).startsWith('/')) return listOf(this, String(request.cursor));
    const enc = encodeURIComponent(keyword);
    const page = pageOf(request.page);
    const movie = await listOf(this, '/s/?wd=' + enc + (page > 1 ? '&page=' + page : ''));
    return {items: movie.items, page, hasNext: Boolean(movie.cursor) && movie.items.length > 0, ...(movie.cursor ? {cursor: movie.cursor} : {})};
  },

  async detail(id) {
    const value = String(id || '').trim();
    if (!/^\d+$/.test(value)) throw Park.error('NOT_FOUND', '视频不存在或已下架');
    let html;
    try {
      html = await getHtml(this, '/v/' + value + '/');
    } catch (error) {
      if (String(error.code || '') === 'NOT_FOUND') throw Park.error('NOT_FOUND', '视频不存在或已下架');
      throw error;
    }
    const doc = Park.html.parse(html);
    const h1 = doc.querySelector('h1.play-title, h1');
    const ogTitle = doc.querySelector('meta[property="og:title"]');
    let title = textOf(h1) || (ogTitle ? String(ogTitle.getAttribute('content') || '').trim() : '');
    title = title.replace(/\s*[-|]\s*18J\.TV\s*$/i, '').trim() || value;
    const ogImage = doc.querySelector('meta[property="og:image"]');
    const ogDesc = doc.querySelector('meta[property="og:description"], meta[name="description"]');
    const chapters = [];
    doc.querySelectorAll('a.ep[href*="/v/"], .eps-group a[href*="/v/"]').forEach(a => {
      const ep = episodeOf(a.getAttribute('href'));
      if (!ep || chapters.some(row => row.id === ep)) return;
      chapters.push({id: ep, title: textOf(a) || ('第' + (chapters.length + 1) + '集')});
    });
    if (!chapters.length) chapters.push({id: value + '-1-1', title: '播放'});
    const tags = [];
    doc.querySelectorAll('a[href^="/s/wd/"]').forEach(a => {
      const t = textOf(a);
      if (t && t.length <= 20 && !tags.includes(t)) tags.push(t);
    });
    return {
      id: value,
      title,
      subtitle: chapters.length > 1 ? chapters.length + ' 集' : '18J.TV',
      cover: ogImage ? imageUrl(ogImage.getAttribute('content')) : '',
      coverAspect: 1.33,
      mediaKind: 'video',
      language: 'zh',
      description: ogDesc ? String(ogDesc.getAttribute('content') || '').trim() : '',
      url: (activeHost || BASE) + '/v/' + value + '/',
      tags: tags.length ? [{namespace: 'tag', label: '标签', tags: tags.slice(0, 20).map(name => ({name, keyword: name}))}] : [],
      chapters: chapters.length > 1 ? chapters : null,
      ...(chapters.length === 1 ? {singleChapterId: chapters[0].id} : {}),
    };
  },

  async videos(id, episodeId) {
    const value = String(id || '').trim();
    if (!/^\d+$/.test(value)) throw Park.error('NOT_FOUND', '视频不存在或已下架');
    let ep = String(episodeId == null ? '' : episodeId);
    if (!/^\d+-\d+-\d+$/.test(ep)) ep = value + '-1-1';
    const html = await getHtml(this, '/v/' + ep + '/');
    const url = mediaOf(html);
    if (!url) throw Park.error('UNSUPPORTED', '该集没有可用的直链播放地址');
    const format = formatOf(url);
    return [{
      url,
      label: '原画',
      preferred: true,
      ...(format ? {format} : {}),
      headers: {Referer: (activeHost || BASE) + '/', 'User-Agent': UA},
    }];
  },
});
})();
