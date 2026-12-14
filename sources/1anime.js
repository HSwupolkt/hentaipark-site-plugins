(function () {
'use strict';

// 第一动漫（MacCMS V10 / 模板 mxone）：按站内导航呈现首页、绅士、里番、短片、3D、图文。
// 视频播放页的 player_aaaa 直接给出 HLS；图文详情按原站顺序输出文字与图片块。
const HOSTS = [
  'https://1anime2026.pro',
  'https://1anime2026.com',
  'https://1anime.me',
];
const UA = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Mobile Safari/537.36';
const TTL = 10 * 60 * 1000;
const LIMIT = 48;

// 站内导航：首页 / 绅士 / 图文；绅士页把里番、短片、3D 作为独立分区并给出「更多」入口。
const FEEDS = [
  {key: 'home', label: '首页', path: 'home', tid: '', kind: 'mixed'},
  {key: 'shenshi', label: '绅士', path: 'vod', tid: '3', kind: 'video'},
  {key: 'lifan', label: '里番', path: 'vod', tid: '20', kind: 'video'},
  {key: 'duanpian', label: '短片', path: 'vod', tid: '21', kind: 'video'},
  {key: 'cg3d', label: '3D', path: 'vod', tid: '22', kind: 'video'},
  {key: 'tuwen', label: '图文', path: 'art', tid: '5', kind: 'article'},
];

// <mirror-core>
// MacCMS / 苹果CMS 站点的共用线路核心。
// 由 tools/sync-maccms.mjs 注入到自包含插件中，不能直接运行。
let activeMirror = '';
const MIRROR_STATE_KEY = '1anime:mirror';
const MIRROR_HOSTS = HOSTS;
const MIRROR_DEFAULT = HOSTS[0];
const MIRROR_HEADERS = {'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml'};
const cache = new Map();
const MIRROR_CACHE = cache;
const MIRROR_RETRY_CODES = new Set([
  'NETWORK', 'TIMEOUT', 'CONNECT_TIMEOUT', 'RECEIVE_TIMEOUT', 'SEND_TIMEOUT',
  'DNS', 'CONNECTION', 'RESPONSE_STREAM',
]);


function confirmError(error, home) {
  if (error && error.code === 'CONFIRM_REQUIRED') {
    return Park.error('CLOUDFLARE', '站点验证暂未完成', {url: home || ''});
  }
  return null;
}

function canSwitchMirror(error) {
  if (!error) return false;
  if (MIRROR_RETRY_CODES.has(error.code)) return true;
  if (error.code === 'HTTP' && ([403, 410, 429, 466].includes(Number(error.status)) || Number(error.status) >= 500)) return true;
  return MIRROR_RETRY_CODES.has(error.reason) || MIRROR_RETRY_CODES.has(error.failureReason);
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

// auto：上次成功 → 默认 → 其余线路；固定：只走用户选择的那一条，不再偷偷换线。
function mirrorOrder(app) {
  const preferred = app && app.config ? String(app.config.mirror || app.config.domain || '') : '';
  if (preferred && preferred !== 'auto') {
    return MIRROR_HOSTS.indexOf(preferred) >= 0 ? [preferred] : [MIRROR_DEFAULT];
  }
  const stored = app && app.store && typeof app.store.get === 'function'
    ? String(app.store.get(MIRROR_STATE_KEY, '') || '')
    : '';
  const list = [];
  for (const host of [stored, MIRROR_DEFAULT].concat(MIRROR_HOSTS)) {
    if (MIRROR_HOSTS.indexOf(host) >= 0 && list.indexOf(host) < 0) list.push(host);
  }
  return list.length ? list : MIRROR_HOSTS.slice();
}

async function fetchHtml(app, path) {
  let lastError = null;
  for (const host of mirrorOrder(app)) {
    try {
      const html = await app.http.text(host + path, {
        timeout: 20000,
        headers: MIRROR_HEADERS,
      });
      if (!html || html.length < 200) throw Park.error('PARSE', '站点返回内容为空');
      if (/Just a moment|cf-chl|Attention Required|验证您是人类|安全验证|人机验证|_cf_chl_opt/i.test(html.slice(0, 65536))) {
        throw Park.error('CLOUDFLARE', '站点要求人机验证', {url: host + '/'});
      }
      activeMirror = host;
      if (app.store && typeof app.store.set === 'function') app.store.set(MIRROR_STATE_KEY, host);
      return {html, host};
    } catch (error) {
      const confirmed = confirmError(error, MIRROR_DEFAULT);
      if (confirmed) throw confirmed;
      lastError = error;
      if (error && error.code === 'NOT_FOUND' && !isDetailPath(path)) { lastError = Park.error('NETWORK', '分类页暂时无法读取'); continue; }
      if (!canSwitchMirror(error)) throw error;
    }
  }
  const statusMapped = httpStatusError(lastError, MIRROR_DEFAULT, path);
  if (statusMapped) throw statusMapped;
  if (lastError && lastError.code) throw lastError;
  throw Park.error('NETWORK', '网络连接失败，请稍后重试');
}

function resetMirrorState() {
  activeMirror = '';
  MIRROR_CACHE.clear();
}
// </mirror-core>

function textOf(node) {
  if (!node) return '';
  return String(Park.html.text(node) || '').replace(/\s+/g, ' ').trim();
}

function absolute(host, value) {
  let text = String(value || '').trim().split('#')[0].replace(/&amp;/g, '&').replace(/^`+|`+$/g, '');
  if (!text || /^(?:data:|javascript:|blob:|about:)/i.test(text)) return '';
  if (text.startsWith('//')) text = 'https:' + text;
  if (/^http:\/\//i.test(text)) text = text.replace(/^http:/i, 'https:');
  let url;
  if (/^https:\/\//i.test(text)) url = text;
  else if (text.startsWith('/')) url = (host || activeMirror || MIRROR_DEFAULT) + text;
  else url = (host || activeMirror || MIRROR_DEFAULT) + '/' + text;
  try {
    const parsed = new URL(url);
    const active = new URL(activeMirror || MIRROR_DEFAULT);
    if (/(^|\.)1anime(?:2026)?\.(?:me|pro|com)$/i.test(parsed.hostname) && parsed.hostname !== active.hostname) {
      parsed.protocol = 'https:';
      parsed.hostname = active.hostname;
      parsed.port = '';
    }
    if (parsed.pathname === '/') return '';
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) return '';
    if (/^(?:localhost|127\.|0\.0\.0\.0|\[::1\])$/i.test(parsed.hostname)) return '';
    return parsed.toString();
  } catch (error) {
    return '';
  }
}

function dayOf(value) {
  const m = /(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ''));
  return m ? m[1] + '-' + m[2] + '-' + m[3] : '';
}

function idsOf(href) {
  const value = String(href || '');
  let m = /\/voddetail\/(\d+)\.html/.exec(value);
  if (m) return {id: m[1], num: m[1], module: 'vod'};
  m = /\/artdetail-(\d+)\.html/.exec(value);
  if (m) return {id: 'artdetail-' + m[1], num: m[1], module: 'art'};
  return null;
}

// 视频与图文是两套编号，同号会撞车；图文 ID 加 artdetail- 前缀，裸数字按视频处理。
function parseId(raw) {
  const text = String(raw || '').trim();
  const m = /^(?:artdetail-)?(\d+)$/.exec(text);
  if (!m) return null;
  const module = /^artdetail-/i.test(text) ? 'art' : '';
  return {num: m[1], module, id: module === 'art' ? 'artdetail-' + m[1] : m[1]};
}

function objectAfter(html, name) {
  const source = String(html || '');
  const key = source.indexOf(name);
  if (key < 0) return null;
  let start = -1;
  for (let index = key + name.length; index < source.length; index++) {
    if (source[index] === '{') { start = index; break; }
    if (source[index] === ';' || source[index] === '<') break;
  }
  if (start < 0) return null;
  let depth = 0;
  let quote = '';
  let escaped = false;
  for (let index = start; index < source.length; index++) {
    const char = source[index];
    if (quote) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === quote) quote = '';
      continue;
    }
    if (char === '"' || char === "'") { quote = char; continue; }
    if (char === '{') depth++;
    else if (char === '}') {
      depth--;
      if (depth === 0) return source.slice(start, index + 1);
    }
  }
  return null;
}

function imageOf(node) {
  if (!node) return '';
  const nodes = node.tagName && node.tagName.toLowerCase() === 'img' ? [node] : Array.from(node.querySelectorAll('img'));
  for (const img of nodes) {
    for (const name of ['z-image-loader-url', 'data-src', 'data-original', 'data-lazy-src', 'data-echo', 'src']) {
      const value = img.getAttribute(name);
      if (!value || /^(?:data:|javascript:|blob:)/i.test(String(value).trim())) continue;
      if (/\/template\//.test(value) || /(?:blank|spacer|placeholder|loading|load)\.(?:gif|png|svg)/i.test(value)) continue;
      if (/avatar|icon|logo|emoji/i.test(value)) continue;
      return value;
    }
  }
  return '';
}

function coverFromStyle(value) {
  const m = /url\(([^)]+)\)/i.exec(String(value || ''));
  return m ? m[1].replace(/^['"]|['"]$/g, '').trim() : '';
}

function pagerOf(doc, page) {
  let totalPages = 0;
  let next = false;
  doc.querySelectorAll('a').forEach(node => {
    const label = textOf(node);
    const href = String(node.getAttribute('href') || '');
    if (!href) return;
    if (label === '下一页') next = true;
    if (label === '尾页') {
      let m = /----------(\d+)---\.html/.exec(href);
      if (!m) m = /-(\d+)\.html/.exec(href);
      if (m) totalPages = Number(m[1]);
    }
  });
  if (totalPages && page >= totalPages) next = false;
  return {totalPages, hasNext: next};
}

function totalOf(doc) {
  const m = /(\d+)\s*部/.exec(textOf(doc.querySelector('h2')) || textOf(doc.querySelector('h1')));
  return m ? Number(m[1]) : 0;
}

function feedPath(feed, page) {
  if (feed.path === 'home') return '/';
  const base = feed.path === 'art' ? '/arttype/' : '/vodtype/';
  return page > 1 ? base + feed.tid + '-' + page + '.html' : base + feed.tid + '.html';
}

function searchPath(keyword, page) {
  const q = encodeURIComponent(String(keyword || '').trim());
  return page > 1 ? '/vodsearch/' + q + '----------' + page + '---.html' : '/vodsearch/' + q + '-------------.html';
}

function videoCard(host, node, feedKind) {
  const link = node.querySelector('.module-item-pic a[href*="/voddetail/"]') || node.querySelector('a[href*="/voddetail/"]');
  if (!link) return null;
  const parsed = idsOf(link.getAttribute('href'));
  if (!parsed || parsed.module !== 'vod') return null;
  const caption = Array.from(node.querySelectorAll('.module-item-caption span')).map(textOf).filter(Boolean);
  const category = textOf(node.querySelector('.video-class')) || caption[1] || '';
  const year = caption[0] || '';
  const region = caption.length > 1 ? caption[caption.length - 1] : '';
  const titleNode = node.querySelector('.module-item-title') || node.querySelector('.video-name a') || link;
  const title = String(titleNode.getAttribute('title') || textOf(titleNode) || '').trim() || parsed.num;
  const status = textOf(node.querySelector('.module-item-text'));
  const cover = absolute(host, imageOf(node));
  return {
    id: parsed.id,
    title,
    subtitle: [category, year, region, status].filter(Boolean).join(' · '),
    cover,
    coverAspect: 0.71,
    mediaKind: 'video',
    url: host + '/voddetail/' + parsed.num + '.html',
    uploaded: '',
  };
}

function articleCard(host, node) {
  const link = node.querySelector('a[href*="/artdetail-"]');
  if (!link) return null;
  const parsed = idsOf(link.getAttribute('href'));
  if (!parsed || parsed.module !== 'art') return null;
  const titleNode = node.querySelector('.detail h4.title a') || link;
  const title = String(titleNode.getAttribute('title') || textOf(titleNode) || '').trim() || parsed.num;
  const meta = textOf(node.querySelector('.detail p.margin-0'));
  const category = (/(?:分类|类型)[：:]\s*(\S+)/.exec(meta) || [])[1] || '';
  const date = dayOf(meta);
  const lazy = node.querySelector('.thumb [data-src], .thumb [data-original], a[data-src], a[data-original]');
  const lazySrc = lazy ? (lazy.getAttribute('data-src') || lazy.getAttribute('data-original') || '') : '';
  const cover = absolute(host, imageOf(node) || lazySrc);
  const description = textOf(node.querySelector('.detail p.hidden-sm'));
  return {
    id: parsed.id,
    title,
    subtitle: [category, date].filter(Boolean).join(' · '),
    cover,
    coverAspect: 0.71,
    mediaKind: 'article',
    language: 'zh',
    url: host + '/artdetail-' + parsed.num + '.html',
    uploaded: date,
    description,
  };
}

function homeVideoCard(host, node) {
  if (node.matches('.module-item')) return videoCard(host, node, 'video');
  if (node.matches('.text-list-item')) {
    const parsed = idsOf(node.getAttribute('href'));
    if (!parsed) return null;
    const title = textOf(node.querySelector('.text-list-title h3')) || parsed.num;
    const status = textOf(node.querySelector('.text-list-title p'));
    return {
      id: parsed.id,
      title,
      subtitle: status,
      cover: '',
      coverAspect: 0.71,
      mediaKind: 'video',
      url: host + '/voddetail/' + parsed.num + '.html',
      uploaded: '',
    };
  }
  if (node.matches('.swiper-slide')) {
    const link = node.querySelector('a[href*="/voddetail/"]');
    if (!link) return null;
    const parsed = idsOf(link.getAttribute('href'));
    if (!parsed) return null;
    const title = String(link.getAttribute('data-name') || textOf(node.querySelector('.txt-info .name')) || parsed.num).trim();
    const category = textOf(node.querySelector('.txt-info .gate span')) || textOf(node.querySelector('.gate'));
    const status = textOf(node.querySelector('.txt-info .info'));
    const styleNode = node.querySelector('.gifpic') || link;
    const cover = absolute(host, coverFromStyle(styleNode.getAttribute('style')));
    return {
      id: parsed.id,
      title,
      subtitle: [category, status].filter(Boolean).join(' · '),
      cover,
      coverAspect: 0.71,
      mediaKind: 'video',
      url: host + '/voddetail/' + parsed.num + '.html',
      uploaded: '',
    };
  }
  if (node.matches('.module-search-item')) {
    const artLink = node.querySelector('a[href*="/artdetail-"]');
    if (artLink) {
      const parsed = idsOf(artLink.getAttribute('href'));
      if (!parsed) return null;
      const titleNode = node.querySelector('.video-name a') || artLink;
      const title = String(titleNode.getAttribute('title') || textOf(titleNode) || '').trim() || parsed.num;
      const category = textOf(node.querySelector('.video-serial'));
      const cover = absolute(host, imageOf(node));
      return {
        id: parsed.id,
        title,
        subtitle: category,
        cover,
        coverAspect: 0.71,
        mediaKind: 'article',
        language: 'zh',
        url: host + '/artdetail-' + parsed.num + '.html',
        uploaded: '',
      };
    }
  }
  return null;
}

function searchCard(host, node) {
  const link = node.querySelector('.video-info h3 a[href*="/voddetail/"]') || node.querySelector('a[href*="/voddetail/"]');
  if (!link) return null;
  const parsed = idsOf(link.getAttribute('href'));
  if (!parsed || parsed.module !== 'vod') return null;
  const title = String(link.getAttribute('title') || textOf(link) || '').trim() || parsed.num;
  const status = textOf(node.querySelector('.video-serial'));
  const aux = Array.from(node.querySelectorAll('.video-info-aux .tag-link')).map(textOf).filter(Boolean);
  const cover = absolute(host, imageOf(node));
  return {
    id: parsed.id,
    title,
    subtitle: [aux[0], aux[1], aux[2], status].filter(Boolean).join(' · '),
    cover,
    coverAspect: 0.71,
    mediaKind: 'video',
    url: host + '/voddetail/' + parsed.num + '.html',
    uploaded: '',
  };
}

function episodesOf(doc, num) {
  const rows = [];
  const seen = new Set();
  doc.querySelectorAll('a[href*="/vodplay/"]').forEach(node => {
    const href = String(node.getAttribute('href') || '');
    const m = /\/vodplay\/(\d+)-(\d+)-(\d+)\.html/.exec(href);
    if (!m || m[1] !== String(num)) return;
    const id = m[2] + '-' + m[3];
    if (seen.has(id)) return;
    seen.add(id);
    const label = textOf(node).replace(/最新$/, '').trim();
    const title = /第\s*0\d+\s*[集话]/.test(label) ? label : '第' + String(m[3]).padStart(2, '0') + '集';
    rows.push({id, title, sid: Number(m[2]), nid: Number(m[3]), path: '/vodplay/' + m[1] + '-' + m[2] + '-' + m[3] + '.html'});
  });
  rows.sort((a, b) => (a.sid - b.sid) || (a.nid - b.nid));
  return rows;
}

function metaOf(doc) {
  const info = {};
  doc.querySelectorAll('.video-info-items').forEach(node => {
    const label = textOf(node.querySelector('.video-info-itemtitle')).replace(/[:：]\s*$/, '');
    if (!label) return;
    const value = textOf(node.querySelector('.video-info-content') || node.querySelector('.video-info-item'));
    info[label] = value.replace(/收起$/, '').trim();
  });
  return info;
}

function tagsOf(doc) {
  const rows = [];
  const seen = new Set();
  doc.querySelectorAll('.video-info-aux a').forEach(node => {
    const name = textOf(node);
    if (!name || seen.has(name) || name === '绅士' || /^\d{4}$/.test(name)) return;
    seen.add(name);
    rows.push({name, keyword: name});
  });
  return rows;
}

async function loadVod(app, id) {
  const {html, host} = await fetchHtml(app, '/voddetail/' + id + '.html');
  const doc = Park.html.parse(html);
  const h1 = doc.querySelector('h1');
  if (!h1) throw Park.error('PARSE', '详情页结构异常');
  const info = metaOf(doc);
  const aux = Array.from(doc.querySelectorAll('.video-info-aux a')).map(textOf).filter(Boolean);
  const category = aux[0] || '';
  const episodes = episodesOf(doc, id);
  const detail = {
    id,
    title: textOf(h1) || id,
    subtitle: [category, info['备注'], dayOf(info['更新'])].filter(Boolean).join(' · '),
    cover: absolute(host, imageOf(doc.querySelector('.video-cover')) || (doc.querySelector('meta[property="og:image"]') || {}).content || ''),
    coverAspect: 0.71,
    mediaKind: 'video',
    url: host + '/voddetail/' + id + '.html',
    description: info['剧情'] || '',
    uploaded: dayOf(info['更新']),
    chapters: episodes.length > 1 ? episodes.map(row => ({id: row.id, title: row.title})) : null,
    singleChapterId: episodes.length ? episodes[0].id : '_',
  };
  const tags = tagsOf(doc);
  if (tags.length) detail.tags = [{namespace: 'tag', label: '标签', tags}];
  return {time: Date.now(), host, module: 'vod', num: id, kind: 'video', detail, episodes};
}

function articleBlocks(host, box) {
  const out = [];
  if (!box) return out;
  const pushImage = img => {
    const src = img.getAttribute('data-src') || img.getAttribute('src') || '';
    const url = absolute(host, src);
    if (!url || /\/template\//.test(url)) return;
    out.push({type: 'image', url});
  };
  for (const child of box.children) {
    const tag = child.tagName ? child.tagName.toLowerCase() : '';
    if (tag === 'img') {
      pushImage(child);
      continue;
    }
    const text = String(Park.html.text(child) || '').trim();
    if (text) out.push({type: 'text', text});
    child.querySelectorAll('img').forEach(pushImage);
  }
  return out;
}

async function loadArt(app, id) {
  const {html, host} = await fetchHtml(app, '/artdetail-' + id + '.html');
  const doc = Park.html.parse(html);
  const h1 = doc.querySelector('h1');
  if (!h1) throw Park.error('PARSE', '详情页结构异常');
  const metaText = textOf(doc.querySelector('.mxone-pannel_bd p'));
  const dateMatch = /更新[：:]\s*([\d-]+\s+[\d:]+)/.exec(metaText);
  const uploaded = dateMatch ? dayOf(dateMatch[1]) : '';
  const links = Array.from(doc.querySelectorAll('a[href*="/arttype/"]')).map(node => ({
    name: textOf(node),
    href: String(node.getAttribute('href') || ''),
  })).filter(row => row.name);
  const leaf = links.find(row => /\/(?:24|25)\.html/.test(row.href));
  const category = leaf ? leaf.name : (links[0] ? links[0].name : '');
  const blocks = articleBlocks(host, doc.querySelector('.news-content'));
  const firstText = blocks.find(row => row.type === 'text');
  const og = doc.querySelector('meta[property="og:image"]');
  const detail = {
    id: 'artdetail-' + id,
    title: textOf(h1) || id,
    subtitle: [category, uploaded].filter(Boolean).join(' · '),
    cover: absolute(host, (og && og.getAttribute('content')) || imageOf(doc.querySelector('.news-content')) || ''),
    coverAspect: 0.71,
    mediaKind: 'article',
    language: 'zh',
    url: host + '/artdetail-' + id + '.html',
    description: firstText ? firstText.text.slice(0, 200) : '',
    uploaded,
    chapters: null,
    singleChapterId: '_',
    blocks,
  };
  return {time: Date.now(), host, module: 'art', num: id, kind: 'article', detail};
}

async function detailOf(app, rawId) {
  const parsed = parseId(rawId);
  if (!parsed) throw Park.error('NOT_FOUND', '作品不存在或已下架');
  const key = parsed.module === 'art' ? 'artdetail-' + parsed.num : parsed.num;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.time < TTL) return hit;
  const entry = parsed.module === 'art' ? await loadArt(app, parsed.num) : await loadVod(app, parsed.num);
  cache.set(key, entry);
  while (cache.size > LIMIT) cache.delete(cache.keys().next().value);
  return entry;
}

function pageResult(items, page, pager, total) {
  const result = {items, page};
  if (total) result.total = total;
  if (pager.totalPages) result.totalPages = pager.totalPages;
  result.hasNext = pager.hasNext;
  if (pager.hasNext) result.cursor = String(page + 1);
  return result;
}

async function fillMissingCovers(app, items) {
  let left = 12;
  for (const item of items) {
    if (item.cover || left <= 0 || !/^https:\/\//.test(item.url)) continue;
    left--;
    try {
      const path = new URL(item.url).pathname;
      const {html, host} = await fetchHtml(app, path);
      const doc = Park.html.parse(html);
      const meta = doc.querySelector('meta[property="og:image"], meta[name="twitter:image"]');
      const cover = absolute(host, (meta && meta.getAttribute('content')) || imageOf(doc.querySelector('.news-content')));
      if (cover) item.cover = cover;
    } catch (_) {}
  }
  return items;
}

async function homeFeed(app) {
  const {html, host} = await fetchHtml(app, '/');
  const doc = Park.html.parse(html);
  const nodes = doc.querySelectorAll('.module-item, .module-search-item, .swiper-slide, a.text-list-item');
  const items = [];
  const seen = new Set();
  nodes.forEach(node => {
    const item = homeVideoCard(host, node);
    if (!item) return;
    const key = item.mediaKind + ':' + item.id;
    if (seen.has(key)) return;
    seen.add(key);
    items.push(item);
  });
  if (!items.length) {
    doc.querySelectorAll('a[href*="/voddetail/"], a[href*="artdetail-"]').forEach(link => {
      const box = link.closest('div,li,article') || link.parentElement;
      const item = homeVideoCard(host, link.matches('.text-list-item') ? link : box);
      if (!item) return;
      const key = item.mediaKind + ':' + item.id;
      if (seen.has(key)) return;
      seen.add(key);
      items.push(item);
    });
  }
  if (!items.length) throw Park.error('PARSE', '首页结构异常');
  await fillMissingCovers(app, items);
  const shown = items.filter(item => item.cover);
  return {items: shown.length ? shown : items, page: 1, hasNext: false};
}

// 播放端只认媒体清单：主清单（#EXT-X-STREAM-INF）会被判为不支持的格式，
// 所以这里把主清单解析成具体的媒体清单地址；探测失败一律回退原地址。
async function mediaListOf(app, url, referer) {
  let text = '';
  try {
    text = String(await app.http.text(url, {timeout: 12000, headers: {Referer: referer}}) || '');
  } catch (_) {
    return '';
  }
  const lines = text.split(/\r?\n/);
  if (!/^#EXTM3U/.test(String(lines[0] || '').trim())) return '';
  let pending = null;
  let best = null;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#EXT-X-STREAM-INF:')) {
      pending = line.slice('#EXT-X-STREAM-INF:'.length);
      continue;
    }
    if (line.startsWith('#') || pending === null) continue;
    const attr = pending;
    pending = null;
    const codecs = (/CODECS="([^"]*)"/i.exec(attr) || [])[1] || '';
    const bandwidth = Number((/BANDWIDTH=(\d+)/i.exec(attr) || [])[1] || 0);
    const size = /RESOLUTION=(\d+)x(\d+)/i.exec(attr);
    const height = size ? Number(size[2]) : 0;
    const rank = (/avc1/i.test(codecs) ? 2 : (/hvc1|hev1/i.test(codecs) ? 0 : 1)) * 1e15 + height * 1e8 + bandwidth;
    if (!best || rank > best.rank) best = {rank, line};
  }
  if (!best) return '';
  try {
    return new URL(best.line, url).href;
  } catch (_) {
    return '';
  }
}

Park.register({
  key: '1anime',
  name: '第一动漫',
  version: '0.1.12',
  minAppVersion: '0.13.3',
  apiVersion: 2,
  type: 'video',
  category: 'anime',
  color: '#E5355F',
  language: 'zh',
  homepage: 'https://1anime2026.pro',
  description: '第一动漫：首页、绅士、里番、短片、3D、图文按原站栏目呈现，支持原生 HLS 播放',
  domains: ['1anime.me', '1anime2026.pro', '1anime2026.com', '577844.xyz', '6782563.xyz', 'i0.wp.com'],
  linkPatterns: [
    '(?:1anime\\.me|1anime2026\\.(?:pro|com))/voddetail/(\\d+)\\.html',
    '(?:1anime\\.me|1anime2026\\.(?:pro|com))/(artdetail-\\d+)\\.html',
  ],
  idPattern: '^(?:artdetail-)?\\d+$',
  idExample: '226',
  searchHint: '搜索里番、动漫名称或演员（原站搜索只检索影片）',
  imageHeaders: {Referer: 'https://1anime2026.pro/', 'User-Agent': UA},
  network: {
    mode: 'auto',
    vpnHint: true,
    headers: {'User-Agent': UA, 'Accept-Language': 'zh-CN,zh;q=0.9'},
  },
  media: {mode: 'native', scope: 'session', origin: 'https://1anime2026.pro', referrerDomains: ['1anime2026.pro', '1anime2026.com', '1anime.me', '577844.xyz', '6782563.xyz']},
  defaultFeed: 'home',
  settings: [{
    key: 'mirror',
    label: '访问线路',
    type: 'select',
    default: 'auto',
    values: [{value: 'auto', label: '自动选择'}].concat(HOSTS.map(host => ({value: host, label: host.replace('https://', '')}))),
  }],
  onSettingsChanged() { resetMirrorState(); },
  feeds: FEEDS.map(feed => ({key: feed.key, label: feed.label})),

  async feed(key, request = {}) {
    const feed = FEEDS.find(row => row.key === key) || FEEDS[0];
    if (feed.path === 'home') return homeFeed(this);
    const page = feed.tid === '3' ? 1 : Math.max(1, Math.floor(Number(request.page) || 1));
    const {html, host} = await fetchHtml(this, feedPath(feed, page));
    const doc = Park.html.parse(html);
    const items = [];
    const seen = new Set();
    if (feed.kind === 'article') {
      doc.querySelectorAll('ul.mxone-vodlist__media > li').forEach(node => {
        const item = articleCard(host, node);
        if (!item) return;
        if (seen.has(item.id)) return;
        seen.add(item.id);
        items.push(item);
      });
    } else {
      doc.querySelectorAll('.module-item').forEach(node => {
        const item = videoCard(host, node, 'video');
        if (!item) return;
        if (seen.has(item.id)) return;
        seen.add(item.id);
        items.push(item);
      });
    }
    if (!items.length) {
      const selector = feed.kind === 'article' ? 'a[href*="artdetail-"]' : 'a[href*="/voddetail/"]';
      doc.querySelectorAll(selector).forEach(link => {
        const box = link.closest('div,li,article') || link.parentElement;
        const item = feed.kind === 'article' ? articleCard(host, box) : videoCard(host, box, 'video');
        if (!item) return;
        const dedupe = item.mediaKind + ':' + item.id;
        if (seen.has(dedupe)) return;
        seen.add(dedupe);
        items.push(item);
      });
    }
    if (!items.length) throw Park.error('PARSE', '列表页结构异常');
    await fillMissingCovers(this, items);
    const shown = items.filter(item => item.cover);
    if (shown.length) items.splice(0, items.length, ...shown);
    const pager = feed.tid === '3' ? {totalPages: 1, hasNext: false} : pagerOf(doc, page);
    return pageResult(items, page, pager, totalOf(doc));
  },

  async search(request = {}) {
    const keyword = String(request.keyword || '').trim();
    const page = Math.max(1, Math.floor(Number(request.page) || 1));
    if (!keyword) return {items: [], page: 1, hasNext: false};
    const {html, host} = await fetchHtml(this, searchPath(keyword, page));
    const doc = Park.html.parse(html);
    const items = [];
    const seen = new Set();
    doc.querySelectorAll('.module-search-item').forEach(node => {
      const item = searchCard(host, node);
      if (!item) return;
      if (seen.has(item.id)) return;
      seen.add(item.id);
      items.push(item);
    });
    return pageResult(items, page, pagerOf(doc, page), 0);
  },

  async detail(id) {
    const entry = await detailOf(this, id);
    return entry.detail;
  },

  async videos(id, episodeId) {
    const entry = await detailOf(this, id);
    if (entry.kind !== 'video') throw Park.error('UNSUPPORTED', '该作品不是视频');
    const episodes = entry.episodes || [];
    if (!episodes.length) throw Park.error('UNSUPPORTED', '该作品没有可播放的剧集');
    const key = String(episodeId == null ? '' : episodeId);
    let episode = episodes.find(row => row.id === key);
    if (!episode) {
      const index = Number(key);
      if (Number.isInteger(index) && index >= 1) episode = episodes[index - 1];
    }
    if (!episode) episode = episodes[0];
    const {html, host} = await fetchHtml(this, episode.path);
    const raw = objectAfter(html, 'player_aaaa') || objectAfter(html, 'MacPlayerConfig');
    if (!raw) throw Park.error('UNSUPPORTED', '播放页没有可读取的播放器配置');
    let data;
    try {
      data = JSON.parse(raw);
    } catch (error) {
      throw Park.error('PARSE', '播放器配置解析失败');
    }
    if (Number(data.encrypt) > 0 && !/^https?:\/\//i.test(String(data.url || ''))) {
      const encoded = String(data.url || '').trim();
      const attempts = [];
      try { attempts.push(decodeURIComponent(atob(encoded))); } catch (_) {}
      try { attempts.push(atob(encoded)); } catch (_) {}
      const hit = attempts.find(item => /^https?:\/\//i.test(String(item || '').trim()));
      if (hit) data.url = String(hit).trim();
    }
    let url = String(data.url || '').trim().replace(/&amp;/g, '&').replace(/\\\//g, '/');
    if (url.startsWith('//')) url = 'https:' + url;
    else if (url.startsWith('/')) url = host + url;
    else if (/^http:\/\//i.test(url)) url = url.replace(/^http:/i, 'https:');
    if (!/^https:\/\//i.test(url)) throw Park.error('UNSUPPORTED', '该集没有可用的直链播放地址');
    if (/\.html?(?:$|[?#])|\/vodplay\/|\/play\//i.test(url)) {
      throw Park.error('UNSUPPORTED', '该集只提供网页播放器，请切换其他线路');
    }
    if (!/\.m3u8(?:$|[?#])|m3u8\.php|\.mp4(?:$|[?#])/i.test(url)) {
      throw Park.error('UNSUPPORTED', '该集没有可识别的视频直链');
    }
    const source = {
      url,
      label: '原画',
      preferred: true,
      headers: {Referer: host + '/'},
    };
    if (/\.m3u8(?:$|[?#])|m3u8\.php/i.test(url)) source.format = 'hls';
    else if (/\.mp4(?:$|[?#])/i.test(url)) source.format = 'mp4';
    if (source.format === 'hls') {
      const resolved = await mediaListOf(this, url, host + '/');
      if (resolved) source.url = resolved;
    }
    return [source];
  },

});
})();
