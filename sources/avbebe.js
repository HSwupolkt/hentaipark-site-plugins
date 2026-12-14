(function () {
'use strict';

/*
 * AVBEBE（WordPress / JNews）——单文件自包含实现，线路使用 mirror 语义。
 *
 * 列表：/archives/category/<slug>/page/<n>/
 * 详情：/archives/<id>
 * 搜索：/?s=<词>&paged=<n>
 *
 * 播放器有四种来源：
 *   1. flowplayer 的 [data-item] JSON，一个 item 一集，sources 内可多清晰度；
 *   2. 原生 <video>/<source>；
 *   3. aiovg 直链；
 *   4. hgcloud/iframe 网页播放，仅在能解析出直链时使用；不再回退旧 WebView 网页播放。
 *
 * 媒体：固定主域 avbebe.org 声明权限，实际 CDN 交给 media.scope: 'session'
 * 逐跳授权；不把 t33.cdn2020.com 之类会更换的 CDN 写进 media.domains。
 */
const BASE = 'https://avbebe.org';
const MIRRORS = ['https://avbebe.org', 'https://avbebe.com'];
const MIRROR_KEY = 'avbebe:lastMirror';
const UA = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Mobile Safari/537.36';
const TTL = 10 * 60 * 1000;
const LIMIT = 8;
const RETRY_CODES = new Set([
  'NETWORK', 'TIMEOUT', 'CONNECT_TIMEOUT', 'RECEIVE_TIMEOUT', 'SEND_TIMEOUT',
  'DNS', 'CONNECTION', 'RESPONSE_STREAM',
]);

const CATEGORIES = {
  new: 'new',
  anime: 'h動畫影片',
  cg3d: '3d動畫',
  short: '泡麵番',
  sub: '高清中字',
  uncensored: '馬賽克破解',
  amateur: '高清素人',
  av: '綜合av',
  'cn-amateur': '華語av/華語av-素人',
  'cn-studio': '華語av/華語av-片商',
};

let activeHost = BASE;
const cache = new Map();


function confirmError(error, home) {
  if (error && error.code === 'CONFIRM_REQUIRED') {
    return Park.error('CLOUDFLARE', '站点验证暂未完成', {url: home || ''});
  }
  return null;
}

function canSwitch(error) {
  if (!error) return false;
  if (RETRY_CODES.has(error.code)) return true;
  if (error.code === 'HTTP' && ([403, 410, 429, 466].includes(Number(error.status)) || Number(error.status) >= 500)) return true;
  return RETRY_CODES.has(error.reason) || RETRY_CODES.has(error.failureReason);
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
  const selected = app && app.config ? String(app.config.mirror || '') : '';
  if (selected && selected !== 'auto') return MIRRORS.includes(selected) ? [selected] : [BASE];
  const saved = app && app.store && typeof app.store.get === 'function'
    ? String(app.store.get(MIRROR_KEY, '') || '')
    : '';
  const list = [];
  for (const host of [saved, BASE].concat(MIRRORS)) {
    if (MIRRORS.includes(host) && !list.includes(host)) list.push(host);
  }
  return list.length ? list : [BASE];
}

function hostOf(value) {
  try {
    return new URL(String(value || '')).hostname.toLowerCase();
  } catch (_) {
    return '';
  }
}

function absolute(value, host) {
  const text = String(value || '').trim().replace(/&amp;/g, '&');
  if (!text || text.startsWith('data:')) return '';
  let url = text;
  if (text.startsWith('//')) url = 'https:' + text;
  else if (text.startsWith('/')) url = host + text;
  else if (!/^https?:\/\//i.test(text)) url = host + '/' + text.replace(/^\.?\//, '');
  url = url.replace(/^http:/i, 'https:');
  try {
    const parsed = new URL(url);
    const active = new URL(activeHost || BASE);
    if (/(^|\.)avbebe\.com$/i.test(parsed.hostname) && parsed.hostname !== active.hostname) {
      parsed.protocol = 'https:';
      parsed.hostname = active.hostname;
      parsed.port = '';
    }
    return parsed.toString();
  } catch (_) { return url; }
}

function imageOf(node, host) {
  if (!node) return '';
  const nodes = node.tagName && node.tagName.toLowerCase() === 'img' ? [node] : Array.from(node.querySelectorAll('img'));
  for (const img of nodes) {
    for (const name of ['z-image-loader-url', 'data-src', 'data-lazy-src', 'data-original', 'data-echo', 'src']) {
      const raw = img.getAttribute(name);
      if (!raw || /^(?:data:|javascript:|blob:)/i.test(String(raw).trim())) continue;
      if (/(?:^|\/)(?:blank|spacer|placeholder|loading|load)\.(?:gif|png|svg)(?:$|[?#])/i.test(raw)) continue;
      if (/avatar|icon|logo|emoji/i.test(raw)) continue;
      const url = absolute(raw, host);
      if (url) return url;
    }
  }
  return '';
}

function idOf(href) {
  const m = /\/archives\/([^/?#]+)/.exec(String(href || ''));
  return m ? decodeURIComponent(m[1]) : '';
}

function workUrl(id) {
  return (activeHost || BASE) + '/archives/' + encodeURIComponent(String(id));
}

function dateOf(text) {
  const m = /(\d{4})[年./-](\d{1,2})[月./-](\d{1,2})/.exec(String(text || ''));
  return m ? m[1] + '-' + String(m[2]).padStart(2, '0') + '-' + String(m[3]).padStart(2, '0') : '';
}

function extension(value) {
  const text = String(value || '').split(/[?#]/)[0];
  const dot = text.lastIndexOf('.');
  return dot < 0 ? '' : text.slice(dot + 1).toLowerCase();
}

function qualityOf(label) {
  const m = /(\d{3,4})\s*[pP]?/.exec(String(label || ''));
  return m ? Number(m[1]) : 0;
}

function sourceOf(url, label, host) {
  const target = absolute(url, host);
  if (!/^https:\/\//i.test(target)) return null;
  if (/\.html?(?:$|[?#])|\/archives\//i.test(target)) return null;
  const hls = /\.m3u8(?:$|[?#])|m3u8\.php/i.test(target);
  const mp4 = /\.mp4(?:$|[?#])/i.test(target);
  const format = hls ? 'hls' : (mp4 ? 'mp4' : (extension(target) || 'mp4'));
  const quality = qualityOf(label);
  return {url: target, format, ...(quality ? {quality, label: quality + 'P'} : {})};
}

function sourceRank(source) {
  const host = hostOf(source.url);
  if (/(^|\.)52cute\.com$/i.test(host)) return 2;
  if (/(^|\.)cdn2020\.com$/i.test(host)) return 0;
  return 1;
}

function pickTitle(doc) {
  const own = doc.querySelector('h1.jeg_post_title, h1.entry-title, article h1');
  const text = Park.html.text(own);
  if (text) return text;
  const og = doc.querySelector('meta[property="og:title"]');
  const meta = og && og.getAttribute('content');
  if (meta) return String(meta).replace(/\s*[-–|│]\s*AVBEBE.*$/i, '').trim();
  return Park.html.text(doc.querySelector('title')).replace(/\s*[-–|│].*$/, '').trim();
}

function pickCover(doc, host) {
  const og = doc.querySelector('meta[property="og:image"]');
  if (og && og.getAttribute('content')) return absolute(og.getAttribute('content'), host);
  const img = doc.querySelector('.jeg_featured img, .jeg_single_img img, article img');
  return imageOf(img, host);
}

function aspectOf(node, fallback) {
  if (!node) return fallback;
  const width = Number(node.getAttribute('width'));
  const height = Number(node.getAttribute('height'));
  return width > 0 && height > 0 ? width / height : fallback;
}

function coverAspectOf(doc, fallback) {
  const widthNode = doc.querySelector('meta[property="og:image:width"]');
  const heightNode = doc.querySelector('meta[property="og:image:height"]');
  const width = Number(widthNode ? widthNode.getAttribute('content') : 0);
  const height = Number(heightNode ? heightNode.getAttribute('content') : 0);
  return width > 0 && height > 0 ? width / height : fallback;
}

function pickTags(doc) {
  const out = [];
  for (const node of doc.querySelectorAll('.jeg_post_tags a, .jeg_meta_tags a')) {
    const name = Park.html.text(node);
    if (!name || out.some(tag => tag.name === name)) continue;
    out.push({name, keyword: name});
  }
  return out;
}

function listItem(article, host) {
  const link = article.querySelector('h3.jeg_post_title a, h2.jeg_post_title a, h3 a, h2 a');
  if (!link) return null;
  const href = absolute(link.getAttribute('href'), host);
  const id = idOf(href);
  if (!id) return null;
  const cover = imageOf(article, host);
  const coverAspect = aspectOf(article.querySelector('img.wp-post-image, .jeg_thumb img, img'), 1.4);
  const date = dateOf(Park.html.text(article.querySelector('.jeg_meta_date')));
  const category = Park.html.text(article.querySelector('.jeg_post_category'));
  return {
    id,
    title: Park.html.text(link) || id,
    subtitle: [date, category].filter(Boolean).join(' · '),
    cover: cover || '',
    coverAspect,
    mediaKind: 'video',
    url: workUrl(id),
    uploaded: date,
  };
}

function parseList(doc, page, host) {
  const seen = new Set();
  const items = [];
  for (const article of doc.querySelectorAll('article.jeg_post, article')) {
    const item = listItem(article, host);
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    items.push(item);
  }
  let maxPage = page;
  for (const node of doc.querySelectorAll('.jeg_pagenav a, .page-numbers a, nav a')) {
    const m = /\/page\/(\d+)/.exec(node.getAttribute('href') || '');
    if (m) maxPage = Math.max(maxPage, Number(m[1]) || 0);
  }
  const counter = /Page\s+(\d+)\s+of\s+(\d+)/i.exec(Park.html.text(doc.body));
  const hasNext = counter ? page < Number(counter[2]) : maxPage > page;
  const shown = items.filter(item => item.cover);
  return {
    items: shown.length ? shown : items,
    page,
    ...(maxPage > page ? {totalPages: maxPage} : {}),
    hasNext,
    ...(hasNext ? {cursor: String(page + 1)} : {}),
  };
}

function directMediaOf(html) {
  const text = String(html || '').replace(/\\\//g, '/');
  const patterns = [
    /https?:\/\/[^\s"'<>\\]+?\.m3u8[^\s"'<>\\]*/i,
    /https?:\/\/[^\s"'<>\\]+?\.mp4[^\s"'<>\\]*/i,
    /(?:source|file|src)\s*[:=]\s*["']([^"']+)["']/i,
  ];
  for (const pattern of patterns) {
    const m = pattern.exec(text);
    if (m) {
      const value = (m[1] || m[0] || '').trim();
      if (/^https?:\/\//i.test(value)) return value;
    }
  }
  return '';
}
function iframeOf(html) {
  const m = /<iframe[^>]+src=["']([^"']+)["']/i.exec(String(html || ''));
  return m ? m[1].replace(/&amp;/g, '&') : '';
}
async function resolvePageMedia(app, page) {
  let current = String(page || '');
  for (let depth = 0; depth < 2 && current; depth += 1) {
    let html;
    try {
      html = await app.http.text(current, {
        timeout: 20000,
        mode: 'native',
        headers: {'User-Agent': UA, Referer: activeHost || BASE, Accept: 'text/html,application/xhtml+xml'},
      });
    } catch (error) {
      const confirmed = confirmError(error, BASE);
      if (confirmed) throw confirmed;
      if (error && error.code === 'HTTP' && [403, 410].includes(Number(error.status))) {
        throw Park.error('UNSUPPORTED', '该播放线路暂时不可用，请切换其他线路');
      }
      throw error;
    }
    if (/Just a moment|cf-chl|Attention Required|验证您是人类|安全验证|人机验证|_cf_chl_opt/i.test(String(html || '').slice(0, 65536))) {
      throw Park.error('CLOUDFLARE', '站点验证暂未完成', {url: (activeHost || BASE) + '/'});
    }
    const direct = directMediaOf(html);
    if (direct) return direct;
    const next = iframeOf(html);
    if (!next || next === current) break;
    current = /^https?:\/\//i.test(next) ? next : new URL(next, current).toString();
  }
  return '';
}

function parseEpisodes(doc, host) {
  const episodes = [];
  const add = episode => {
    if (!episode || (!episode.sources.length && !episode.page)) return;
    const exists = episodes.some(row => row.title === episode.title && row.page === episode.page &&
      row.sources.length === episode.sources.length &&
      row.sources.every((source, index) => source.url === episode.sources[index].url));
    if (!exists) episodes.push(episode);
  };

  let index = 0;
  for (const node of doc.querySelectorAll('[data-item]')) {
    const raw = node.getAttribute('data-item');
    if (!raw) continue;
    let data = null;
    const candidates = [raw, Park.html.unescape(raw)];
    if (/%7B/i.test(raw)) {
      try { candidates.push(decodeURIComponent(raw)); } catch (_) {}
    }
    for (const text of candidates) {
      try { data = JSON.parse(text); } catch (_) { data = null; }
      if (data && Array.isArray(data.sources)) break;
    }
    if (!data || !Array.isArray(data.sources)) continue;
    const sources = data.sources
      .map(source => sourceOf(source && source.src, source && (source.label || source.resolution || source.size), host))
      .filter(Boolean);
    if (!sources.length) continue;
    sources.sort((left, right) => sourceRank(right) - sourceRank(left));
    index += 1;
    add({
      title: String(data.title || data.name || ('第' + String(index).padStart(2, '0') + '集')),
      sources,
    });
  }

  const sources = [];
  for (const node of doc.querySelectorAll('video[src], source[src]')) {
    const source = sourceOf(node.getAttribute('src'), node.getAttribute('size') || node.getAttribute('label') || node.getAttribute('res') || '', host);
    if (source && !sources.some(row => row.url === source.url)) sources.push(source);
  }
  if (sources.length) {
    sources.sort((left, right) => sourceRank(right) - sourceRank(left));
    add({title: episodes.length ? '其他线路' : '正片', sources});
  }

  if (!episodes.length) {
    for (const node of doc.querySelectorAll('iframe[src], iframe[data-src]')) {
      const page = absolute(node.getAttribute('src') || node.getAttribute('data-src'), host);
      if (/^https:\/\//i.test(page)) {
        add({title: '网页播放', page, sources: []});
        break;
      }
    }
  }
  return episodes;
}

function toChapters(episodes) {
  return episodes.map((episode, index) => ({
    id: String(index),
    title: episode.title || ('第' + String(index + 1).padStart(2, '0') + '集'),
  }));
}

function categoryUrl(key, page) {
  const slug = CATEGORIES[key];
  const suffix = slug.split('/').map(encodeURIComponent).join('/');
  return '/archives/category/' + suffix + (page > 1 ? '/page/' + page : '');
}

Park.register({
  key: 'avbebe',
  name: 'AVBEBE',
  version: '0.1.13',
  minAppVersion: '0.13.3',
  apiVersion: 2,
  type: 'video',
  category: 'jav',
  color: '#C2185B',
  language: 'zh',
  homepage: BASE,
  description: '中文 AV 视频站，支持原站分类、搜索与直链/网页播放',
  domains: ['avbebe.org', 'avbebe.com'],
  linkPatterns: ['(?:avbebe\\.org|avbebe\\.com)/archives/(\\d[0-9a-z-]{0,63})'],
  idPattern: '^(\\d[0-9a-z-]{0,63})$',
  idExample: '123456',
  // 封面实际在 avbebe.com 的 uploads 路径，重写到 .org 后部分图片会因 .org Referer
  // 触发 403/超时；图片只带 UA，列表与详情均实测 200。
  imageHeaders: {'User-Agent': UA},
  network: {
    mode: 'auto',
    vpnHint: true,
    headers: {'User-Agent': UA, 'Referer': BASE + '/', 'Accept-Language': 'zh-CN,zh;q=0.9'},
  },
  media: {mode: 'native', scope: 'session', origin: BASE, referrerDomains: ['avbebe.org', 'avbebe.com']},
  settings: [{
    key: 'mirror',
    label: '访问线路',
    type: 'select',
    default: 'auto',
    values: [{value: 'auto', label: '自动选择'}].concat(MIRRORS.map(host => ({value: host, label: host.replace('https://', '')}))),
  }],
  defaultFeed: 'new',
  feeds: [
    {key: 'new', label: '新番'},
    {key: 'anime', label: '動畫卡通'},
    {key: 'cg3d', label: '3D動畫'},
    {key: 'short', label: '泡麵番'},
    {key: 'sub', label: '高清中字'},
    {key: 'uncensored', label: '無碼破解'},
    {key: 'amateur', label: '高清素人'},
    {key: 'av', label: '綜合AV'},
    {key: 'cn-amateur', label: '華語素人'},
    {key: 'cn-studio', label: '華語片商'},
  ],
  searchHint: '搜索作品名、番号或标签；也可直接粘贴作品链接',

  async fetch(path, params) {
    let lastError = null;
    for (const host of mirrorOrder(this)) {
      try {
        const html = await this.http.text(host + path, {
          params,
          timeout: 25000,
          headers: {Referer: host + '/', 'User-Agent': UA},
        });
        if (!html || !/<\/html>|<article|<body/i.test(html)) throw Park.error('PARSE', '站点返回无效数据');
        if (/Just a moment|cf-chl|Attention Required|验证您是人类|安全验证|人机验证|_cf_chl_opt/i.test(html.slice(0, 65536))) {
          throw Park.error('CLOUDFLARE', '站点要求人机验证', {url: host + '/'});
        }
        activeHost = host;
        if (this.store && typeof this.store.set === 'function') this.store.set(MIRROR_KEY, host);
        return {html, doc: Park.html.parse(html), host};
      } catch (error) {
        const confirmed = confirmError(error, BASE);
        if (confirmed) throw confirmed;
        lastError = error;
        if (error && error.code === 'NOT_FOUND' && !isDetailPath(path)) { lastError = Park.error('NETWORK', '分类页暂时无法读取'); continue; }
        if (!canSwitch(error)) throw error;
      }
    }
    const statusMapped = httpStatusError(lastError, BASE, path);
  if (statusMapped) throw statusMapped;
  if (lastError && lastError.code) throw lastError;
    throw Park.error('NETWORK', '网络连接失败，请稍后重试');
  },

  async feed(key, request = {}) {
    if (!Object.prototype.hasOwnProperty.call(CATEGORIES, key)) throw Park.error('CONFIG', '未知列表');
    const page = Math.max(1, Math.floor(Number(request.page) || 1));
    const {doc, host} = await this.fetch(categoryUrl(key, page));
    return parseList(doc, page, host);
  },

  async search(request = {}) {
    const keyword = String(request.keyword || '').trim();
    const page = Math.max(1, Math.floor(Number(request.page) || 1));
    if (!keyword) return {items: [], page: 1, hasNext: false};
    const {doc, host} = await this.fetch('/', page > 1 ? {s: keyword, paged: page} : {s: keyword});
    return parseList(doc, page, host);
  },

  async detail(id) {
    const {doc, host} = await this.fetch('/archives/' + encodeURIComponent(String(id)));
    const title = pickTitle(doc);
    if (!title) throw Park.error('NOT_FOUND', '作品不存在或已被删除');
    const episodes = parseEpisodes(doc, host);
    cache.set(String(id), {time: Date.now(), episodes, host});
    while (cache.size > LIMIT) cache.delete(cache.keys().next().value);
    const cover = pickCover(doc, host);
    const coverAspect = coverAspectOf(doc, 0.75);
    const tags = pickTags(doc);
    const category = Park.html.text(doc.querySelector('h1 ~ .jeg_meta_category a, .jeg_post_category a, .jeg_meta_category a'));
    const summary = doc.querySelector('meta[name="description"]');
    const description = Park.html.text(doc.querySelector('.jeg_post_subtitle, .jeg_post_excerpt')) ||
      (summary && summary.getAttribute('content')) || '';
    const date = dateOf(Park.html.text(doc.querySelector('.jeg_meta_date')));
    return {
      id: String(id),
      title,
      subtitle: [category, date].filter(Boolean).join(' · '),
      cover,
      coverAspect,
      mediaKind: 'video',
      url: workUrl(id),
      uploaded: date,
      description: String(description).slice(0, 600),
      tags: tags.length ? [{namespace: 'tag', label: '标签', tags}] : [],
      chapters: episodes.length > 1 ? toChapters(episodes) : null,
    };
  },

  async videos(id, episodeId) {
    const episodes = await this.episodesOf(id);
    const index = Number(episodeId);
    const episode = Number.isInteger(index) && index >= 0 && index < episodes.length ? episodes[index] : episodes[0];
    if (!episode) throw Park.error('UNSUPPORTED', '该作品没有可用的播放线路');
    if (episode.page) {
      const direct = await resolvePageMedia(this, episode.page);
      if (!direct) throw Park.error('UNSUPPORTED', '该线路需要在网页中播放，请切换其他线路');
      const format = /\.m3u8(?:$|[?#])|\/hls\//i.test(direct) ? 'hls' : (/\.mp4(?:$|[?#])/i.test(direct) ? 'mp4' : undefined);
      return [{
        url: direct,
        label: '原画',
        preferred: true,
        ...(format ? {format} : {}),
        // 播放器只接受 referer/origin/accept/accept-language，带 User-Agent 会被判为不允许的请求头。
        headers: {Referer: episode.page},
      }];
    }
    const list = episode.sources.map(source => ({
      ...(source.quality ? {quality: source.quality, label: source.label} : {label: '原画'}),
      url: source.url,
      format: source.format === 'hls' ? 'hls' : source.format,
      headers: {Referer: activeHost || BASE},
    }));
    if (!list.length) throw Park.error('UNSUPPORTED', '该作品没有可用的直链');
    list.sort((left, right) => (right.quality || 0) - (left.quality || 0));
    list[0].preferred = true;
    return list;
  },


  async episodesOf(id) {
    const key = String(id);
    const hit = cache.get(key);
    if (hit && Date.now() - hit.time < TTL) return hit.episodes;
    const {doc, host} = await this.fetch('/archives/' + encodeURIComponent(key));
    const episodes = parseEpisodes(doc, host);
    cache.set(key, {time: Date.now(), episodes, host});
    while (cache.size > LIMIT) cache.delete(cache.keys().next().value);
    return episodes;
  },

  i18n: {
    'zh-Hant': {
      '中文 AV 视频站，支持分类、搜索与直链/网页播放': '中文 AV 影片站，支援分類、搜尋與直鏈/網頁播放',
      '新番': '新番', '動畫卡通': '動畫卡通', '3D動畫': '3D動畫', '泡麵番': '泡麵番',
      '高清中字': '高清中字', '無碼破解': '無碼破解', '高清素人': '高清素人', '綜合AV': '綜合AV',
      '華語素人': '華語素人', '華語片商': '華語片商', '网页播放': '網頁播放',
      '作品不存在或已被删除': '作品不存在或已被刪除', '站点返回无效数据': '網站傳回無效資料',
    },
    en: {
      '中文 AV 视频站，支持分类、搜索与直链/网页播放': 'Chinese AV site with categories, search and direct/web playback',
      '新番': 'New', '動畫卡通': 'Animation', '3D動畫': '3D', '泡麵番': 'Short',
      '高清中字': 'Subbed HD', '無碼破解': 'Uncensored', '高清素人': 'Amateur HD', '綜合AV': 'AV',
      '華語素人': 'Chinese amateur', '華語片商': 'Chinese studio', '网页播放': 'Web player',
      '作品不存在或已被删除': 'This work does not exist or has been removed',
      '站点返回无效数据': 'The site returned invalid data',
    },
  },
});
})();
