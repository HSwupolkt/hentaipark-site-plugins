(function () {
'use strict';

// 夜社（MacCMS V10 / 苹果CMS，模板 panghu）原样映射：
// 导航 = 首页 / 视频 / 有声 / 写真 / 漫画 / 小说 / 夜生活 / 影视（含全部子分类），顺序与站内一致。
// 作品类型由站点自身决定：vods3 视频、asms3 有声、albs3 图集、coms3 漫画、novs3 小说。
const HOSTS = [
  'https://yeshezy.cc',
  'https://yeshezy2.com',
  'https://yeshezy.sbs',
  'https://yeshezy.xyz',
  'https://yeshezy.cfd',
];
const UA = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Mobile Safari/537.36';
const TTL = 10 * 60 * 1000;
const LIMIT = 48;
// 夜社新图床 vods3.* / pic3.* 的源站会间歇性返回 503；仅对这些图片域走图片代理，
// 详情页封面和视频直链仍保持原站地址，避免把播放地址也代理掉。
const IMAGE_PROXY = 'https://wsrv.nl/?url=';
const IMAGE_PROXY_HOSTS = /(?:^|\.)(?:ejhx7q0rrrnhamudki\.com|yzzyimg\.online)$/i;

// 完全照站内导航：path=home 取首页，vod=/vodtype，art=/arttype；kind 只用于兜底判定。
const FEEDS = [
  {key: 'home', label: '首页', path: 'home', tid: '', kind: 'video'},
  {key: 'video', label: '视频', path: 'vod', tid: '1', kind: 'video'},
  {key: 'ai_drama', label: 'AI短剧', path: 'vod', tid: '28', kind: 'video'},
  {key: 'drama_edge', label: '擦边短剧', path: 'vod', tid: '10', kind: 'video'},
  {key: 'cn', label: '国产视频', path: 'vod', tid: '6', kind: 'video'},
  {key: 'jav', label: '日本AV', path: 'vod', tid: '7', kind: 'video'},
  {key: 'west', label: '欧美情色', path: 'vod', tid: '9', kind: 'video'},
  {key: 'krbj', label: '韩国BJ', path: 'vod', tid: '43', kind: 'video'},
  {key: 'hanime', label: 'H动漫', path: 'vod', tid: '8', kind: 'video'},
  {key: 'voice', label: '有声', path: 'vod', tid: '2', kind: 'video'},
  {key: 'voice_novel', label: '有声小说', path: 'vod', tid: '11', kind: 'video'},
  {key: 'voice_song', label: '淫词艳曲', path: 'vod', tid: '12', kind: 'video'},
  {key: 'voice_mai', label: '激情骚麦', path: 'vod', tid: '13', kind: 'video'},
  {key: 'gallery', label: '写真', path: 'vod', tid: '3', kind: 'comic'},
  {key: 'xiuren', label: '秀人系列', path: 'vod', tid: '14', kind: 'comic'},
  {key: 'cos', label: '网红COS', path: 'vod', tid: '16', kind: 'comic'},
  {key: 'global', label: '各国套图', path: 'vod', tid: '18', kind: 'comic'},
  {key: 'ai_art', label: 'AI绘图', path: 'vod', tid: '44', kind: 'comic'},
  {key: 'private', label: '内购私拍', path: 'vod', tid: '17', kind: 'comic'},
  {key: 'agency', label: '机构套图', path: 'vod', tid: '15', kind: 'comic'},
  {key: 'comic', label: '漫画', path: 'vod', tid: '4', kind: 'comic'},
  {key: 'kr_comic', label: '韩国H漫', path: 'vod', tid: '19', kind: 'comic'},
  {key: 'jp_comic', label: '日本H漫', path: 'vod', tid: '20', kind: 'comic'},
  {key: 'cg3d', label: '3D漫画', path: 'vod', tid: '21', kind: 'comic'},
  {key: 'novel', label: '小说', path: 'art', tid: '5', kind: 'novel'},
  {key: 'novel_city', label: '都市生活', path: 'art', tid: '22', kind: 'novel'},
  {key: 'novel_school', label: '学生校园', path: 'art', tid: '23', kind: 'novel'},
  {key: 'novel_family', label: '家庭乱伦', path: 'art', tid: '24', kind: 'novel'},
  {key: 'novel_fantasy', label: '玄幻武侠', path: 'art', tid: '25', kind: 'novel'},
  {key: 'novel_system', label: '系统穿越', path: 'art', tid: '26', kind: 'novel'},
  {key: 'novel_fanfic', label: '同人改编', path: 'art', tid: '27', kind: 'novel'},
  {key: 'nightlife', label: '夜生活', path: 'art', tid: '54', kind: 'novel'},
  {key: 'nightlife_th', label: '泰国夜生活', path: 'art', tid: '55', kind: 'novel'},
  {key: 'movie', label: '影视', path: 'vod', tid: '45', kind: 'video'},
  {key: 'movie_hot', label: '精彩电影', path: 'vod', tid: '46', kind: 'video'},
  {key: 'drama_hot', label: '热门网剧', path: 'vod', tid: '47', kind: 'video'},
  {key: 'variety', label: '热门综艺', path: 'vod', tid: '48', kind: 'video'},
  {key: 'anime_hot', label: '热血动漫', path: 'vod', tid: '49', kind: 'video'},
  {key: 'short_hot', label: '精彩短剧', path: 'vod', tid: '50', kind: 'video'},
  {key: 'explain', label: '电影解说', path: 'vod', tid: '53', kind: 'video'},
  {key: 'hongguo', label: '红果短剧', path: 'vod', tid: '51', kind: 'video'},
  {key: 'oversea', label: '海外短剧', path: 'vod', tid: '52', kind: 'video'},
];

const LABEL_KIND = {};
for (const feed of FEEDS) LABEL_KIND[feed.label] = feed.kind;

// <mirror-core>
// MacCMS / 苹果CMS 站点的共用线路核心。
// 由 tools/sync-maccms.mjs 注入到自包含插件中，不能直接运行。
let activeMirror = '';
const MIRROR_STATE_KEY = 'yeshe:mirror';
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
  let text = String(value || '').trim().split('#')[0].replace(/&amp;/g, '&').replace(/^`|`$/g, '');
  if (!text) return '';
  if (text.startsWith('//')) text = 'https:' + text;
  if (/^http:\/\//i.test(text)) text = text.replace(/^http:/i, 'https:');
  if (/^https:\/\//i.test(text)) {
    try {
      const parsed = new URL(text);
      const active = new URL(activeMirror || MIRROR_DEFAULT);
      if (/(^|\.)yeshezy(?:\d*)?\.(?:com|cc|sbs|xyz|cfd)$/i.test(parsed.hostname) || /^yeshex\.com$/i.test(parsed.hostname)) {
        parsed.protocol = 'https:';
        parsed.hostname = active.hostname;
        parsed.port = '';
      }
      return parsed.toString();
    } catch (_) { return text; }
  }
  let url;
  if (text.startsWith('/')) url = (host || activeMirror || MIRROR_DEFAULT) + text;
  else url = (host || activeMirror || MIRROR_DEFAULT) + '/' + text;
  try {
    const parsed = new URL(url);
    if (parsed.pathname === '/') return '';
    return parsed.toString();
  } catch (_) {
    return '';
  }
}

function imageUrl(host, value) {
  const raw = String(value || '').trim().replace(/^`+|`+$/g, '').replace(/&amp;/g, '&');
  if (!raw || /^(?:data:|javascript:|blob:|about:)/i.test(raw)) return '';
  if (/(?:^|\/)(?:blank|spacer|placeholder|loading|load)\.(?:gif|png|svg)(?:$|[?#])/i.test(raw)) return '';
  let url;
  try { url = new URL(raw, String(host || activeMirror || MIRROR_DEFAULT) + '/'); } catch (_) { return ''; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return '';
  if (/^(?:localhost|127\.|0\.0\.0\.0|\[::1\])$/i.test(url.hostname)) return '';
  if (IMAGE_PROXY_HOSTS.test(url.hostname)) {
    return IMAGE_PROXY + encodeURIComponent(url.href);
  }
  return url.href;
}

function dayOf(value) {
  const m = /(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ''));
  return m ? m[1] + '-' + m[2] + '-' + m[3] : '';
}

function secondsOf(value) {
  const text = String(value || '').trim();
  let m = /^(\d{1,2}):(\d{2}):(\d{2})$/.exec(text);
  if (m) return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  m = /^(\d{1,3}):(\d{2})$/.exec(text);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  return 0;
}

function idsOf(href) {
  const value = String(href || '');
  let m = /\/voddetail\/(\d+)\.html/.exec(value);
  if (m) return {id: m[1], num: m[1], module: 'vod'};
  m = /\/artdetail-(\d+)\.html/.exec(value);
  if (m) return {id: 'artdetail-' + m[1], num: m[1], module: 'art'};
  return null;
}

// 视频与小说是两套编号，同一个数字可能同时存在；用前缀区分，裸数字按视频处理。
function parseId(raw) {
  const text = String(raw || '').trim();
  const m = /^(?:artdetail-)?(\d+)$/.exec(text);
  if (!m) return null;
  const module = /^artdetail-/i.test(text) ? 'art' : '';
  return {num: m[1], module, id: module === 'art' ? 'artdetail-' + m[1] : m[1]};
}

function coverOf(node) {
  if (!node) return '';
  const nodes = node.tagName && node.tagName.toLowerCase() === 'img' ? [node] : Array.from(node.querySelectorAll('img'));
  for (const img of nodes) {
    for (const name of ['z-image-loader-url', 'data-original', 'data-src', 'data-lazy-src', 'data-echo', 'src']) {
      const raw = img.getAttribute(name);
      if (!raw || /^(?:data:|javascript:|blob:)/i.test(String(raw).trim())) continue;
      if (/(?:^|\/)(?:blank|spacer|placeholder|loading|load)\.(?:gif|png|svg)(?:$|[?#])/i.test(raw)) continue;
      if (/avatar|icon|logo|emoji/i.test(raw)) continue;
      return raw;
    }
  }
  return '';
}

function kindOfCover(cover) {
  if (/\/\/vods3\./.test(cover) || /\/\/asms3\./.test(cover)) return 'video';
  if (/\/\/albs3\./.test(cover) || /\/\/coms3\./.test(cover)) return 'comic';
  if (/\/\/novs3\./.test(cover)) return 'novel';
  return '';
}

// 站内卡片上的分类名就是导航名，用它兜底（首页与搜索里会出现外部图片域）。
function kindOfLabel(label) {
  const text = String(label || '').trim();
  if (!text) return '';
  if (LABEL_KIND[text]) return LABEL_KIND[text];
  if (/小说|夜生活|吃瓜/.test(text)) return 'novel';
  if (/漫画|图集|写真|套图|COS|私拍|绘图/.test(text)) return 'comic';
  if (/视频|短剧|电影|网剧|综艺|动漫|有声|AV|情色|BJ/.test(text)) return 'video';
  return '';
}

function parsePager(doc, page) {
  const tip = textOf(doc.querySelector('.mac_pages .page_tip'));
  const current = /当前\s*(\d+)\s*\/\s*(\d+)\s*页/.exec(tip);
  const total = /共\s*(\d+)\s*条/.exec(tip);
  const pageNow = current ? Number(current[1]) : page;
  const pageTotal = current ? Number(current[2]) : 0;
  const hasNext = pageTotal ? pageNow < pageTotal : Boolean(doc.querySelector('.mac_pages a[title="下一页"]'));
  return {page: pageNow, total: total ? Number(total[1]) : 0, hasNext};
}

function feedPath(feed, page) {
  if (feed.path === 'home') return '/';
  const base = feed.path === 'art' ? '/arttype/' : '/vodtype/';
  return page > 1 ? base + feed.tid + '-' + page + '.html' : base + feed.tid + '.html';
}

function toItem(host, node, feedKind) {
  const pic = node.querySelector('a.pic') || node.querySelector('a[href*="/voddetail/"]') || node.querySelector('a[href*="/artdetail-"]');
  if (!pic) return null;
  const parsed = idsOf(pic.getAttribute('href'));
  if (!parsed) return null;
  const label = textOf(pic.querySelector('.type'));
  const cover = imageUrl(host, coverOf(pic));
  const mediaKind = kindOfCover(cover) || kindOfLabel(label) || feedKind || 'video';
  const title = String(pic.getAttribute('title') || textOf(node.querySelector('.info .title')) || textOf(pic)).trim() || parsed.num;
  const item = {
    id: parsed.id,
    title,
    subtitle: [label, textOf(pic.querySelector('.time'))].filter(Boolean).join(' · '),
    cover,
    coverAspect: 0.75,
    mediaKind,
    url: host + (parsed.module === 'art' ? '/artdetail-' + parsed.num + '.html' : '/voddetail/' + parsed.num + '.html'),
    uploaded: dayOf(textOf(node.querySelector('.info .time'))),
  };
  if (mediaKind === 'novel') item.language = 'zh';
  return item;
}

function searchItem(host, row) {
  const link = row.querySelector('a.blocka') || row.querySelector('h3.title a');
  if (!link) return null;
  const parsed = idsOf(link.getAttribute('href'));
  if (!parsed) return null;
  const titleLink = row.querySelector('h3.title a') || link;
  const labels = Array.from(row.querySelectorAll('p')).map(textOf);
  const pick = prefix => {
    const hit = labels.find(row2 => row2.indexOf(prefix) === 0) || '';
    return hit.slice(prefix.length).replace(/^[:：]\s*/, '').trim();
  };
  const cover = imageUrl(host, coverOf(row));
  const mediaKind = kindOfCover(cover) || kindOfLabel(textOf(row.querySelector('.type'))) || 'video';
  const duration = pick('时长');
  return {
    id: parsed.id,
    title: String(titleLink.getAttribute('title') || textOf(titleLink)).trim() || parsed.num,
    subtitle: [pick('类型'), pick('图片') || pick('章节') || pick('集数'), duration, pick('更新')].filter(Boolean).join(' · '),
    cover,
    coverAspect: 0.75,
    mediaKind,
    url: host + (parsed.module === 'art' ? '/artdetail-' + parsed.num + '.html' : '/voddetail/' + parsed.num + '.html'),
    uploaded: dayOf(pick('更新')),
    duration: secondsOf(duration),
  };
}

function formatOf(url) {
  const value = String(url || '').split('#')[0];
  if (/\.m3u8(?:$|[?#])|m3u8\.php/i.test(value)) return 'hls';
  if (/\.mp4(?:$|[?#])/i.test(value)) return 'mp4';
  return '';
}

function episodesOf(doc) {
  const list = [];
  doc.querySelectorAll('.videolist .list').forEach((row, index) => {
    const link = row.querySelector('a.link');
    const button = row.querySelector('a.btn');
    let raw = textOf(link);
    let title = '';
    let url = '';
    const split = raw.indexOf('$');
    if (split >= 0) {
      title = raw.slice(0, split).trim();
      url = raw.slice(split + 1).trim();
    }
    if (!url && link) {
      const onclick = link.getAttribute('onclick') || '';
      const m = /setCopyData\(['"]([^'"]+)['"]\)/.exec(onclick);
      if (m) url = m[1].trim();
    }
    if (!formatOf(url)) return;
    const href = button ? String(button.getAttribute('href') || '') : '';
    const parts = /\/vodplay\/\d+-(\d+)-(\d+)\.html/.exec(href);
    list.push({
      id: parts ? parts[1] + '-' + parts[2] : String(index + 1),
      title: title || ('第' + (list.length + 1) + '集'),
      url,
    });
  });
  return list;
}

function pagesFromDetail(doc) {
  const pages = [];
  doc.querySelectorAll('.videolist .list a.link').forEach(node => {
    const raw = textOf(node);
    const split = raw.indexOf('$');
    const url = split >= 0 ? raw.slice(split + 1).trim() : '';
    if (/^https:\/\//.test(url) && !/\.m3u8(\?|$)/i.test(url)) pages.push({url});
  });
  return pages;
}

function cartoonOf(doc) {
  const rows = [];
  doc.querySelectorAll('.cartoonlist .list').forEach(node => {
    const name = textOf(node.querySelector('.name'));
    const btn = node.querySelector('a.btn');
    const parts = /\/vodplay\/\d+-(\d+)-(\d+)\.html/.exec(btn ? String(btn.getAttribute('href') || '') : '');
    if (!parts) return;
    const id = parts[1] + '-' + parts[2];
    if (rows.some(row => row.id === id)) return;
    rows.push({id, title: name || ('第' + (rows.length + 1) + '话')});
  });
  return rows;
}

function novelChaptersOf(doc) {
  const rows = [];
  doc.querySelectorAll('.videolist .list').forEach(node => {
    const btn = node.querySelector('a.btn');
    const href = btn ? String(btn.getAttribute('href') || '') : '';
    const parts = /\/artrss-\d+\/nid\/(\d+)\.html/.exec(href);
    if (!parts) return;
    const title = textOf(node.querySelector('a.link')).replace(/\(\d+字\)\s*$/, '').trim();
    rows.push({id: parts[1], title: title || ('第' + parts[1] + '章')});
  });
  return rows;
}

function pagesOfPlay(doc) {
  const pages = [];
  doc.querySelectorAll('.picslist .list img').forEach(img => {
    const url = img.getAttribute('data-original') || img.getAttribute('data-src') || img.getAttribute('src') || '';
    if (/^https:\/\//.test(url)) pages.push({url});
  });
  return pages;
}

function tagsOf(doc) {
  const rows = [];
  doc.querySelectorAll('.tags a').forEach(node => {
    const name = textOf(node);
    if (name) rows.push({name, keyword: name});
  });
  return rows;
}

function metaOf(doc) {
  const meta = {};
  doc.querySelectorAll('.detailinfo p').forEach(node => {
    const label = textOf(node.querySelector('span')).replace(/[:：]\s*$/, '');
    if (!label) return;
    meta[label] = textOf(node).replace(label, '').replace(/^[:：]\s*/, '').trim();
  });
  return meta;
}

async function loadVod(app, id, host) {
  const {html, host: realHost} = await fetchHtml(app, '/voddetail/' + id + '.html');
  const doc = Park.html.parse(html);
  const h1 = doc.querySelector('h1');
  if (!h1) throw Park.error('PARSE', '详情页结构异常');
  const meta = metaOf(doc);
  const categoryNode = doc.querySelector('.detailinfo a[href*="/vodtype/"]');
  const episodes = episodesOf(doc);
  const pages = pagesFromDetail(doc);
  const cartoon = cartoonOf(doc);
  let kind = 'video';
  let chapters = null;
  let singleChapterId = '_';
  if (cartoon.length) {
    kind = 'comic';
    chapters = cartoon;
  } else if (episodes.length) {
    if (episodes.length > 1) chapters = episodes.map(row => ({id: row.id, title: row.title}));
    else singleChapterId = episodes[0].id;
  } else if (pages.length) {
    kind = 'comic';
  }
  const detail = {
    id,
    title: textOf(h1) || id,
    subtitle: [textOf(categoryNode) || meta['分类'], meta['集数'] || meta['图片'] || meta['章节'], dayOf(meta['更新'])].filter(Boolean).join(' · '),
    cover: imageUrl(realHost, coverOf(doc.querySelector('.detailpic'))),
    coverAspect: 0.75,
    mediaKind: kind,
    url: realHost + '/voddetail/' + id + '.html',
    description: textOf(doc.querySelector('.tjuqing')),
    uploaded: dayOf(meta['更新']),
    duration: secondsOf(meta['时长']),
    chapters,
    singleChapterId,
  };
  const tags = tagsOf(doc);
  if (tags.length) detail.tags = [{namespace: 'tag', label: '标签', tags}];
  return {time: Date.now(), host: realHost, module: 'vod', num: id, kind, detail, episodes, pages};
}

async function loadArt(app, id) {
  const {html, host} = await fetchHtml(app, '/artdetail-' + id + '.html');
  const doc = Park.html.parse(html);
  const h1 = doc.querySelector('h1');
  if (!h1) throw Park.error('PARSE', '详情页结构异常');
  const meta = metaOf(doc);
  const categoryNode = doc.querySelector('.detailinfo a[href*="/arttype/"]');
  const chapters = novelChaptersOf(doc);
  const detail = {
    id: 'artdetail-' + id,
    title: textOf(h1) || id,
    subtitle: [textOf(categoryNode) || meta['分类'], meta['状态'], dayOf(meta['更新'])].filter(Boolean).join(' · '),
    cover: imageUrl(host, coverOf(doc.querySelector('.detailpic'))),
    coverAspect: 0.75,
    mediaKind: 'novel',
    language: 'zh',
    url: host + '/artdetail-' + id + '.html',
    description: textOf(doc.querySelector('.tjuqing')),
    uploaded: dayOf(meta['更新']),
    chapters: chapters.length > 1 ? chapters : null,
    singleChapterId: chapters.length === 1 ? chapters[0].id : '_',
  };
  const tags = tagsOf(doc);
  if (tags.length) detail.tags = [{namespace: 'tag', label: '标签', tags}];
  return {time: Date.now(), host, module: 'art', num: id, kind: 'novel', detail, chapters};
}

async function detailOf(app, rawId) {
  const parsed = parseId(rawId);
  if (!parsed) throw Park.error('NOT_FOUND', '作品不存在或已下架');
  const num = parsed.num;
  const module = parsed.module;
  const keys = module === 'art' ? ['artdetail-' + num] : [num];
  for (const key of keys) {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.time < TTL) return hit;
  }
  let entry;
  if (module === 'art') {
    entry = await loadArt(app, num);
  } else if (module === 'vod') {
    entry = await loadVod(app, num);
  } else {
    try {
      entry = await loadVod(app, num);
    } catch (error) {
      if (!error || error.code !== 'NOT_FOUND') throw error;
      entry = await loadArt(app, num);
    }
  }
  cache.set(entry.module === 'art' ? 'artdetail-' + num : num, entry);
  while (cache.size > LIMIT) cache.delete(cache.keys().next().value);
  return entry;
}

function pageResult(items, page, pager) {
  const result = {items, page};
  if (pager.total) result.total = pager.total;
  result.hasNext = pager.hasNext;
  if (pager.hasNext) result.cursor = String(page + 1);
  return result;
}

Park.register({
  key: 'yeshe',
  name: '夜社',
  version: '0.2.14',
  minAppVersion: '0.13.3',
  apiVersion: 2,
  type: 'video',
  category: 'adult',
  color: '#E23B4E',
  language: 'zh',
  homepage: 'https://yeshex.com',
  description: '夜社：按原站导航映射首页、视频、有声、写真、漫画、小说、夜生活、影视，支持阅读与原生播放',
  domains: ['yeshex.com', 'yeshezy2.com', 'yeshezy.cc', 'yeshezy.sbs', 'yeshezy.xyz', 'yeshezy.cfd'],
  linkPatterns: ['(?:yeshex\\.com|yeshezy[0-9a-z.]*)/voddetail/(\\d+)\\.html', '(?:yeshex\\.com|yeshezy[0-9a-z.]*)/(artdetail-\\d+)\\.html'],
  idPattern: '^(?:artdetail-)?\\d+$',
  idExample: '718173',
  searchHint: '搜索作品名、演员或标签（原站搜索只检索视频库）',
  imageHeaders: {Referer: 'https://yeshezy.cc/', 'User-Agent': UA},
  network: {
    mode: 'auto',
    vpnHint: true,
    headers: {'User-Agent': UA, 'Accept-Language': 'zh-CN,zh;q=0.9'},
  },
  media: {mode: 'native', scope: 'session', origin: 'https://yeshezy.cc', referrerDomains: ['yeshezy2.com', 'yeshezy.cc', 'yeshezy.sbs', 'yeshezy.xyz', 'yeshezy.cfd']},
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
    const page = Math.max(1, Math.floor(Number(request.page) || 1));
    const {html, host} = await fetchHtml(this, feedPath(feed, page));
    const doc = Park.html.parse(html);
    const items = [];
    const seen = new Set();
    doc.querySelectorAll('.modulemod .listwap .list').forEach(node => {
      const item = toItem(host, node, feed.kind);
      if (!item) return;
      const dedupe = item.mediaKind + ':' + item.id;
      if (seen.has(dedupe)) return;
      seen.add(dedupe);
      items.push(item);
    });
    if (!items.length) {
      doc.querySelectorAll('a[href*="/voddetail/"], a[href*="/artdetail-"]').forEach(link => {
        const node = link.closest('.list, li, .module-item, .public-list-box, article, div') || link.parentElement;
        const item = toItem(host, node, feed.kind);
        if (!item) return;
        const dedupe = item.mediaKind + ':' + item.id;
        if (seen.has(dedupe)) return;
        seen.add(dedupe);
        items.push(item);
      });
    }
    if (feed.path === 'home') return {items, page: 1, hasNext: false};
    return pageResult(items, page, parsePager(doc, page));
  },

  async search(request = {}) {
    const keyword = String(request.keyword || '').trim();
    const page = Math.max(1, Math.floor(Number(request.page) || 1));
    if (!keyword) return {items: [], page: 1, hasNext: false};
    const path = '/vodsearch/-------------.html?wd=' + encodeURIComponent(keyword) + '&page=' + page;
    const {html, host} = await fetchHtml(this, path);
    const doc = Park.html.parse(html);
    const items = [];
    const seen = new Set();
    doc.querySelectorAll('.search .row').forEach(node => {
      const item = searchItem(host, node);
      if (!item) return;
      const dedupe = item.mediaKind + ':' + item.id;
      if (seen.has(dedupe)) return;
      seen.add(dedupe);
      items.push(item);
    });
    return pageResult(items, page, parsePager(doc, page));
  },

  async detail(id) {
    const entry = await detailOf(this, id);
    return entry.detail;
  },

  async chapter(id, chapterId) {
    const entry = await detailOf(this, id);
    if (entry.kind !== 'comic') throw Park.error('UNSUPPORTED', '该作品不是图片内容');
    const requested = String(chapterId == null ? '' : chapterId);
    if (entry.detail.chapters && entry.detail.chapters.length) {
      const exact = entry.detail.chapters.find(row => row.id === requested);
      const target = exact ? exact.id : entry.detail.chapters[0].id;
      const {html} = await fetchHtml(this, '/vodplay/' + entry.num + '-' + target + '.html');
      const pages = pagesOfPlay(Park.html.parse(html));
      if (!pages.length) throw Park.error('UNSUPPORTED', '该话没有可读取的图片');
      return {pages};
    }
    if (entry.pages && entry.pages.length) return {pages: entry.pages};
    throw Park.error('UNSUPPORTED', '该作品没有可读取的图片');
  },

  async textChapter(id, chapterId) {
    const entry = await detailOf(this, id);
    if (entry.kind !== 'novel') throw Park.error('UNSUPPORTED', '该作品不是文字内容');
    const chapters = entry.chapters || [];
    const requested = String(chapterId == null ? '' : chapterId);
    const picked = chapters.find(row => row.id === requested) || chapters[0];
    if (!picked) throw Park.error('UNSUPPORTED', '该作品没有可阅读的章节');
    const {html} = await fetchHtml(this, '/artrss-' + entry.num + '/nid/' + picked.id + '.html');
    const doc = Park.html.parse(html);
    const box = doc.querySelector('.picslist .content');
    const paragraphs = box ? Park.html.paragraphs(box).map(row => String(row).trim()).filter(Boolean) : [];
    if (!paragraphs.length) throw Park.error('UNSUPPORTED', '该章没有可阅读的正文');
    const name = textOf(doc.querySelector('.picslist .name.novel'));
    const split = name.lastIndexOf(' - ');
    return {title: split >= 0 ? name.slice(split + 3).trim() : picked.title, paragraphs};
  },

  async videos(id, episodeId) {
    const entry = await detailOf(this, id);
    const episodes = entry.episodes || [];
    if (!episodes.length) throw Park.error('UNSUPPORTED', '该内容没有可在线播放的视频');
    const key = String(episodeId == null ? '' : episodeId);
    let episode = episodes.find(row => row.id === key);
    if (!episode) {
      const index = Number(key);
      if (Number.isInteger(index) && index >= 1) episode = episodes[index - 1];
    }
    if (!episode) episode = episodes[0];
    if (!episode.url) throw Park.error('UNSUPPORTED', '该集没有可播放地址');
    let url = String(episode.url || '').trim();
    if (/^http:\/\//i.test(url)) url = url.replace(/^http:/i, 'https:');
    if (!/^https:\/\//i.test(url) || /\.html?(?:$|[?#])|\/vodplay\//i.test(url)) {
      throw Park.error('UNSUPPORTED', '该集只提供网页播放器，请切换其他线路');
    }
    return [{
      url,
      format: formatOf(url) || 'hls',
      label: '原画',
      preferred: true,
    }];
  },

});
})();
