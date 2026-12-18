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
// 站点有两套前端：新前端（导航含「动漫」，/type/、/filter/、/play/）只在 yeshex.com；
// 旧前端在 yeshezy.* 线路。两套数据 ID 不通用，动漫以新版为准，读不到时回落旧版。
// 源站发布页（superyemi.github.io）给的官方备用线路，大陆可直连；
// 这些线路会对 HTML 做一层 base64 包装，抓取后需要解包。
const FRONT_HOSTS = [
  'https://5wg796yd3mxu.fsjyjdoor.com',
  'https://a47hrz5g8eyx.fsjyjdoor.com',
  'https://whgr65eaxjz2.fsjyjdoor.com',
  'https://pr892nq35vk7.fsjyjdoor.com',
  'https://4rw83qhe7apz.huazhouren.net',
  'https://7zajm4sdek5t.huazhouren.net',
  'https://d5mh8gawpytq.huazhouren.net',
  'https://akr8pgvw75c2.huazhouren.net',
  'https://yeshex.com',
];
let frontHost = '';
const FRONT_HOST_KEY = 'yeshe:front-host';
const FRONT_LIST_KEY = 'yeshe:front-hosts';
const FRONT_LIST_TTL = 6 * 60 * 60 * 1000;
const PUB_PAGE = 'https://superyemi.github.io/';
let frontHosts = FRONT_HOSTS.slice();
let frontHostsAt = 0;
const frontHostDown = new Map();
const FRONT_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
  'Cache-Control': 'no-cache',
  'Pragma': 'no-cache',
  'Referer': 'https://yeshex.com/',
  'Sec-Fetch-Dest': 'document',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'same-origin',
  'Sec-Fetch-User': '?1',
  'Upgrade-Insecure-Requests': '1',
  'sec-ch-ua': '"Chromium";v="131", "Not_A Brand";v="24"',
  'sec-ch-ua-mobile': '?0',
  'sec-ch-ua-platform': '"Windows"',
};
let frontWarm = false;
let frontDownUntil = 0;
const FRONT_DOWN_KEY = 'yeshe:front-down';
const FRONT_DOWN_TTL = 6 * 60 * 60 * 1000;
const TTL = 10 * 60 * 1000;
const LIMIT = 48;
// 夜社新图床 vods3.* / pic3.* 的源站会间歇性返回 503；仅对这些图片域走图片代理，
// 详情页封面和视频直链仍保持原站地址，避免把播放地址也代理掉。
const IMAGE_PROXY = 'https://wsrv.nl/?url=';
const IMAGE_PROXY_HOSTS = /(?:^|\.)(?:ejhx7q0rrrnhamudki\.com|wztswx5izri7ulks1e\.com|yzzyimg\.online)$/i;

// 一级分类照站内导航（F12 的 ul.navs）：首页 / 视频 / 动漫 / 有声 / 漫画 / 写真 / 小说 / 影视。
// 二级子分类不占一级位置，放进该分类的「分类」筛选里。
// route = 新版前端路由（/type/、/ntype/），legacy = 旧版 panghu 模板路由（/vodtype/、/arttype/）做兜底。
const FEEDS = [
  {key: 'home', label: '首页', route: '', legacy: '', kind: 'video'},
  {key: 'video', label: '视频', route: 'type/2', legacy: 'vod/1', kind: 'video', subs: [
    {id: '13', label: 'AI短剧', legacy: 'vod/28'},
    {id: '11', label: '国产视频', legacy: 'vod/6'},
    {id: '12', label: '日本AV', legacy: 'vod/7'},
    {id: '14', label: '欧美无码', legacy: 'vod/9'},
    {id: '35', label: '韩国BJ', legacy: 'vod/43'},
  ]},
  // 动漫以新版前端为准：/type/1.html 与 /filter/{id}.html，每页 30 条；
  // 新版读不到时整段回落旧线路（H动漫类型页 + 分类名筛选），解析按页面结构自动识别。
  {key: 'anime', label: '动漫', route: 'type/1', kind: 'video', front: true, subs: [
    {id: '7', label: '同人作品'},
    {id: '8', label: '动画卡通'},
    {id: '10', label: '3D动漫'},
    {id: '9', label: '中文动漫'},
    {id: '32', label: '里番'},
    {id: '33', label: '泡面番'},
  ]},
  {key: 'voice', label: '有声', route: 'type/3', legacy: 'vod/2', kind: 'video', subs: [
    {id: '15', label: '有声小说', legacy: 'vod/11'},
    {id: '16', label: '淫词艳曲', legacy: 'vod/12'},
    {id: '17', label: '激情骚麦', legacy: 'vod/13'},
  ]},
  {key: 'comic', label: '漫画', route: 'type/4', legacy: 'vod/4', kind: 'comic', subs: [
    {id: '18', label: '韩国H漫', legacy: 'vod/19'},
    {id: '19', label: '日本H漫', legacy: 'vod/20'},
    {id: '31', label: '3D漫画', legacy: 'vod/21'},
  ]},
  {key: 'gallery', label: '写真', route: 'type/5', legacy: 'vod/3', kind: 'comic', subs: [
    {id: '20', label: '秀人系列', legacy: 'vod/14'},
    {id: '22', label: '网红COS', legacy: 'vod/16'},
    {id: '21', label: '机构套图', legacy: 'vod/15'},
    {id: '23', label: '内购私拍', legacy: 'vod/17'},
    {id: '34', label: 'AI绘图', legacy: 'vod/44'},
    {id: '24', label: '各国套图', legacy: 'vod/18'},
  ]},
  {key: 'novel', label: '小说', route: 'ntype/6', legacy: 'art/5', kind: 'novel', subs: [
    {id: '25', label: '都市生活', legacy: 'art/22'},
    {id: '26', label: '学生校园', legacy: 'art/23'},
    {id: '27', label: '家庭乱伦', legacy: 'art/24'},
    {id: '28', label: '玄幻武侠', legacy: 'art/25'},
    {id: '29', label: '系统穿越', legacy: 'art/26'},
    {id: '30', label: '同人改编', legacy: 'art/27'},
  ]},
  {key: 'movie', label: '影视', route: 'type/37', legacy: 'vod/45', kind: 'video', subs: [
    {id: '38', label: '精彩电影', legacy: 'vod/46'},
    {id: '39', label: '热门网剧', legacy: 'vod/47'},
    {id: '40', label: '热门综艺', legacy: 'vod/48'},
    {id: '41', label: '热血动漫', legacy: 'vod/49'},
    {id: '42', label: '精彩短剧', legacy: 'vod/50'},
    {id: '43', label: '电影解说', legacy: 'vod/53'},
  ]},
];

const LABEL_KIND = {};
for (const feed of FEEDS) {
  LABEL_KIND[feed.label] = feed.kind;
  for (const sub of feed.subs || []) LABEL_KIND[sub.label] = feed.kind;
}

// 选中筛选里的子分类时，临时把路由换成该子分类，翻页与解析逻辑不变。
function resolveFeed(feed, options) {
  const picked = options && options.cat != null ? String(options.cat) : '';
  const pick = picked || feed.defaultCat || '';
  const sub = pick && pick !== 'all' && feed.subs ? feed.subs.find(row => row.id === pick) : null;
  if (!sub) return {key: feed.key, label: feed.label, route: feed.route, legacy: feed.legacy, q: feed.q, front: feed.front, kind: feed.kind};
  return {
    key: feed.key,
    label: sub.label,
    route: feed.route.split('/')[0] + '/' + sub.id,
    legacy: sub.legacy || '',
    q: sub.q || '',
    front: feed.front,
    filterId: sub.id,
    kind: feed.kind,
  };
}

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

// route 形如 'type/2'、'ntype/6'、'vod/1'、'art/5'，分别落到 /type/、/ntype/、/vodtype/、/arttype/。
// 带 q 的分类改用站点「按分类名筛选」路由：/vodsearch/----名称---------.html（第 N 页为 ----名称------N---）。
function feedPath(route, page, q, filterId) {
  if (filterId) {
    if (filterId === 'all') return page > 1 ? '/filter/1/page/' + page + '.html' : '/filter/1.html';
    return page > 1 ? '/filter/' + filterId + '/page/' + page + '.html' : '/filter/' + filterId + '.html';
  }
  if (q) {
    const enc = encodeURIComponent(q);
    return page > 1 ? '/vodsearch/----' + enc + '------' + page + '---.html' : '/vodsearch/----' + enc + '---------.html';
  }
  if (!route) return '/';
  const cut = route.indexOf('/');
  const kind = route.slice(0, cut);
  const id = route.slice(cut + 1);
  const base = kind === 'vod' ? '/vodtype/' : kind === 'art' ? '/arttype/' : '/' + kind + '/';
  return page > 1 ? base + id + '-' + page + '.html' : base + id + '.html';
}

// 备用线路会把整页 HTML 塞进 <script>var a="<base64>"</script>，浏览器靠 JS 解包。
// 这里自己实现 base64 解码，不依赖运行环境是否提供 atob。
const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function decodeBase64(input) {
  const text = String(input || '').replace(/[^A-Za-z0-9+/=]/g, '');
  let out = '';
  let buffer = 0;
  let bits = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charAt(i);
    if (ch === '=') break;
    const value = B64_CHARS.indexOf(ch);
    if (value < 0) continue;
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out += String.fromCharCode((buffer >> bits) & 0xff);
    }
  }
  return out;
}

function unwrapFront(html) {
  const hit = /var\s+a\s*=\s*"([A-Za-z0-9+/=]{200,})"/.exec(html);
  if (!hit) return html;
  try {
    const bin = decodeBase64(hit[1]);
    let out = '';
    for (let i = 0; i < bin.length; i++) {
      out += '%' + ('00' + bin.charCodeAt(i).toString(16)).slice(-2);
    }
    return decodeURIComponent(out);
  } catch (error) {
    return html;
  }
}

function readCachedHosts(app) {
  if (!app.store || typeof app.store.get !== 'function') return;
  try {
    const data = JSON.parse(String(app.store.get(FRONT_LIST_KEY, '') || ''));
    if (data && Array.isArray(data.list) && data.list.length && Date.now() - Number(data.at || 0) < FRONT_LIST_TTL) {
      frontHosts = data.list.concat(FRONT_HOSTS.filter(host => data.list.indexOf(host) < 0));
      frontHostsAt = Number(data.at || 0);
    }
  } catch (error) {
    // 缓存损坏就重新发现。
  }
}

// 发布页会不定期换备用域名，这里按页面上的「优化线路 / 主站」链接重新发现。
async function refreshFrontHosts(app) {
  try {
    const html = await app.http.text(PUB_PAGE, {timeout: 12000, headers: FRONT_HEADERS});
    const doc = Park.html.parse(html);
    const found = [];
    doc.querySelectorAll('a').forEach(node => {
      const href = String(node.getAttribute('href') || '');
      if (!/^https:\/\//i.test(href)) return;
      if (!/优化线路|主站|备用/.test(textOf(node))) return;
      const host = (/^https:\/\/([^\/]+)/.exec(href) || [])[1];
      if (!host) return;
      const base = 'https://' + host;
      if (found.indexOf(base) < 0 && base !== PUB_PAGE.replace(/\/$/, '')) found.push(base);
    });
    if (found.length) {
      frontHosts = found.concat(FRONT_HOSTS.filter(host => found.indexOf(host) < 0));
      frontHostsAt = Date.now();
      if (app.store && typeof app.store.set === 'function') {
        app.store.set(FRONT_LIST_KEY, JSON.stringify({list: frontHosts, at: frontHostsAt}));
      }
      return true;
    }
  } catch (error) {
    // 发布页打不开就继续用内置线路。
  }
  return false;
}

async function ensureFrontHosts(app, force) {
  if (!frontHostsAt) readCachedHosts(app);
  if (!force && frontHostsAt && Date.now() - frontHostsAt < FRONT_LIST_TTL) return;
  await refreshFrontHosts(app);
}

// 新版前端：优先上次成功的线路，其次发布页发现的线路，最后内置主站。
async function fetchFront(app, path, force) {
  await ensureFrontHosts(app, false);
  const stored = app.store && typeof app.store.get === 'function' ? String(app.store.get(FRONT_HOST_KEY, '') || '') : '';
  const buildOrder = () => {
    const list = [];
    for (const host of [stored, frontHost].concat(frontHosts)) {
      if (host && list.indexOf(host) < 0) list.push(host);
    }
    return list;
  };

  let order = buildOrder();
  let lastError = null;
  const notes = [];
  for (let round = 0; round < 2; round++) {
    for (const host of order) {
    if (Date.now() < (frontHostDown.get(host) || 0)) continue;
    const url = host + path;
    try {
      let html = await app.http.text(url, {
        timeout: 15000,
        headers: Object.assign({}, FRONT_HEADERS, {Referer: host + '/'}),
      });
      html = unwrapFront(html);
      if (!html || html.length < 500) throw Park.error('PARSE', '页面为空', {url});
      if (!/module-poster-item|player_aaaa/.test(html)) {
        throw Park.error('PARSE', '新版页面结构异常', {url});
      }
      frontHost = host;
      frontHostDown.delete(host);
      if (app.store && typeof app.store.set === 'function') app.store.set(FRONT_HOST_KEY, host);
      return {html, host};
    } catch (error) {
        lastError = error;
        notes.push(host.replace('https://', '') + ':' + (error && (error.status || error.code) || 'ERR'));
        frontHostDown.set(host, Date.now() + 10 * 60 * 1000);
      }
    }
    // 所有线路都失败：刷新一次发布页，换上新地址再试一轮。
    if (round === 0 && await refreshFrontHosts(app)) {
      order = buildOrder();
      continue;
    }
    break;
  }

  const detail = notes.slice(0, 3).join('；');
  throw Park.error('NETWORK', '新版动漫线路不可用' + (detail ? '（' + detail + '）' : ''), {url: path});
}

async function fetchFeedPage(app, feed, page) {
  if (!feed.route) return fetchHtml(app, '/');
  if (feed.front) {
    // 动漫只认源站新版，线路不可用时直接报错，不再混入旧站数据。
    return fetchFront(app, feedPath(feed.route, page, '', feed.filterId || 'all'));
  }
  const attempts = [];
  if (feed.q) attempts.push(() => fetchHtml(app, feedPath(feed.route, page, feed.q)));
  else {
    if (feed.legacy) attempts.push(() => fetchHtml(app, feedPath(feed.legacy, page)));
    attempts.push(() => fetchHtml(app, feedPath(feed.route, page)));
  }
  let lastError = null;
  for (const attempt of attempts) {
    try {
      return await attempt();
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || Park.error('NETWORK', '分类页暂时无法读取');
}

function toItem(host, node, feedKind) {
  const pic = node.querySelector('a.pic') || node.querySelector('a[href*="/voddetail/"]') || node.querySelector('a[href*="/artdetail-"]');
  if (!pic) return null;
  const parsed = idsOf(pic.getAttribute('href'));
  if (!parsed) return null;
  const label = textOf(pic.querySelector('.type'));
  const rawCover = coverOf(pic);
  const cover = imageUrl(host, rawCover);
  const mediaKind = kindOfCover(rawCover) || kindOfLabel(label) || feedKind || 'video';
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
  const rawCover = coverOf(row);
  const cover = imageUrl(host, rawCover);
  const mediaKind = kindOfCover(rawCover) || kindOfLabel(textOf(row.querySelector('.type'))) || 'video';
  const duration = pick('时长');
  return {
    id: parsed.id,
    title: String(titleLink.getAttribute('title') || textOf(titleLink)).trim() || parsed.num,
    subtitle: [pick('类型'), pick('图片') || pick('章节') || pick('集数'), duration, pick('更新')].filter(Boolean).join(' · '),
    classes: pick('类型'),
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
    const isImage = /\.(?:jpe?g|png|webp|gif|avif|bmp)(?:\?|#|$)/i.test(url) || /\/\/(?:albs3|coms3)\./i.test(url);
    if (/^https:\/\//.test(url) && isImage) pages.push({url});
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

// 旧站（yeshezy.*）与新版前端（yeshex.com）编号各自独立、数字会相撞：
// 例如 327757 在旧站是漫画《[猫岛礼] 绝对满欲[中漫]》，在新版前端却是另一部视频。
// 必须记住每个编号来自哪套站点，详情、播放、章节都按同一来源解析，不能交叉回落。
const ID_ORIGIN_KEY = 'yeshe:id-origin';
const ID_ORIGIN_LIMIT = 2000;
const idOrigin = new Map();
let idOriginLoaded = false;

function loadIdOrigin(app) {
  if (idOriginLoaded) return;
  idOriginLoaded = true;
  try {
    const store = app && app.store;
    if (!store || typeof store.get !== 'function') return;
    const rows = JSON.parse(String(store.get(ID_ORIGIN_KEY, '') || '[]'));
    if (!Array.isArray(rows)) return;
    for (const row of rows) {
      if (Array.isArray(row) && (row[1] === 'front' || row[1] === 'legacy') && /^\d+$/.test(String(row[0] || ''))) {
        idOrigin.set(String(row[0]), row[1]);
      }
    }
  } catch (error) {
    // 索引损坏时按未知编号处理。
  }
}

function saveIdOrigin(app) {
  try {
    const store = app && app.store;
    if (!store || typeof store.set !== 'function') return;
    store.set(ID_ORIGIN_KEY, JSON.stringify(Array.from(idOrigin.entries()).slice(-ID_ORIGIN_LIMIT)));
  } catch (error) {
    // 存不下不影响本次解析。
  }
}

function rememberOrigin(app, id, origin) {
  const key = String(id || '');
  if (!/^\d+$/.test(key) || (origin !== 'front' && origin !== 'legacy')) return;
  if (idOrigin.has(key)) idOrigin.delete(key);
  idOrigin.set(key, origin);
  while (idOrigin.size > ID_ORIGIN_LIMIT) idOrigin.delete(idOrigin.keys().next().value);
}

function markListed(app, items, origin) {
  for (const item of items || []) rememberOrigin(app, item && item.id, origin);
  saveIdOrigin(app);
}

function originOfLink(url) {
  const value = String(url || '');
  if (/\/play\/\d+\/\d+\/\d+\.html/.test(value)) return 'front';
  if (/\/(?:voddetail\/\d+|artdetail-\d+)\.html/.test(value)) return 'legacy';
  return '';
}

// 详情接口可能带列表里的预览条目：用它的地址判断这条内容来自哪套站点。
function previewOrigin(preview, rawId) {
  let value = preview;
  if (typeof value === 'string') {
    try { value = JSON.parse(value); } catch (error) { return ''; }
  }
  if (!value || typeof value !== 'object') return '';
  if (value.id != null && String(value.id) !== String(rawId)) return '';
  return originOfLink(value.url) || originOfLink(value.sourceUrl) || originOfLink(value.link);
}

// 新版前端的播放页：player_aaaa 里直接给出 m3u8 与作品信息。
async function loadFront(app, id) {
  const {html} = await fetchFront(app, '/play/' + id + '/1/1.html');
  const hit = /player_aaaa\s*=\s*(\{[\s\S]*?\})\s*<\/script>/.exec(html);
  if (!hit) throw Park.error('PARSE', '播放页结构异常');
  let data;
  try {
    data = JSON.parse(hit[1]);
  } catch (error) {
    throw Park.error('PARSE', '播放页结构异常');
  }
  const vod = data.vod_data || {};
  const url = String(data.url || '').trim();
  const episodes = url && formatOf(url) ? [{id: '1', title: '正片', url}] : [];
  return {
    time: Date.now(), host: frontHost || FRONT_HOSTS[0], module: 'vod', num: id, kind: 'video',
    detail: {
      id,
      title: String(vod.vod_name || '').trim() || id,
      subtitle: String(vod.vod_class || '').split(',').slice(0, 2).join(' · '),
      cover: imageUrl(frontHost || FRONT_HOSTS[0], String(vod.vod_pic || '')),
      coverAspect: 0.75,
      mediaKind: 'video',
      url: (frontHost || FRONT_HOSTS[0]) + '/play/' + id + '/1/1.html',
      chapters: null,
      singleChapterId: '_',
    },
    episodes,
    pages: [],
  };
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
  } else {
    // 结构没命中时按封面图床或分类名兜底，避免把图片作品当成视频（直接显示「立即播放」）。
    kind = kindOfCover(coverOf(doc.querySelector('.detailpic'))) ||
      kindOfLabel(textOf(categoryNode) || meta['分类']) || 'video';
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

function cacheHit(key) {
  const hit = cache.get(key);
  return hit && Date.now() - hit.time < TTL ? hit : null;
}

function cachePut(key, entry) {
  cache.set(key, entry);
  while (cache.size > LIMIT) cache.delete(cache.keys().next().value);
  return entry;
}

async function detailOf(app, rawId, preview) {
  const parsed = parseId(rawId);
  if (!parsed) throw Park.error('NOT_FOUND', '作品不存在或已下架');
  const num = parsed.num;
  const module = parsed.module;
  if (module === 'art') {
    const key = 'artdetail-' + num;
    return cacheHit(key) || cachePut(key, await loadArt(app, num));
  }
  loadIdOrigin(app);
  const frontKey = 'front:' + num;
  // 来源以列表预览为准，其次用最近一次列表/搜索记录的来源；都没有才算未知编号。
  const origin = previewOrigin(preview, rawId) || idOrigin.get(num) || '';
  if (origin === 'front') {
    const hit = cacheHit(frontKey);
    if (hit) {
      rememberOrigin(app, num, 'front');
      return hit;
    }
    const entry = await loadFront(app, num);
    rememberOrigin(app, num, 'front');
    saveIdOrigin(app);
    return cachePut(frontKey, entry);
  }
  if (origin === 'legacy') {
    const hit = cacheHit(num);
    if (hit) {
      rememberOrigin(app, num, 'legacy');
      return hit;
    }
    const entry = await loadVod(app, num);
    rememberOrigin(app, num, 'legacy');
    saveIdOrigin(app);
    return cachePut(num, entry);
  }
  // 没见过的裸编号（旧链接、历史记录）：沿用旧站优先的顺序尝试，命中后记住来源。
  const legacyHit = cacheHit(num);
  if (legacyHit) return legacyHit;
  const frontHit = cacheHit(frontKey);
  if (frontHit) return frontHit;
  let firstError = null;
  try {
    const entry = await loadVod(app, num);
    rememberOrigin(app, num, 'legacy');
    saveIdOrigin(app);
    return cachePut(num, entry);
  } catch (error) {
    firstError = error;
  }
  try {
    const entry = await loadArt(app, num);
    rememberOrigin(app, num, 'legacy');
    saveIdOrigin(app);
    return cachePut('artdetail-' + num, entry);
  } catch (artError) {
    // 继续尝试新版前端。
  }
  try {
    const entry = await loadFront(app, num);
    rememberOrigin(app, num, 'front');
    saveIdOrigin(app);
    return cachePut(frontKey, entry);
  } catch (frontError) {
    throw firstError || frontError;
  }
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
  version: '0.4.2',
  minAppVersion: '0.13.3',
  apiVersion: 2,
  type: 'video',
  category: 'adult',
  color: '#E23B4E',
  language: 'zh',
  homepage: 'https://yeshex.com',
  description: '夜社：一级分类对齐站内导航（首页/视频/动漫/有声/漫画/写真/小说/影视），子分类进筛选，支持阅读与原生播放',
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
  media: {mode: 'native', scope: 'session', origin: 'https://yeshezy.cc', referrerDomains: ['yeshex.com','fsjyjdoor.com','huazhouren.net', 'yeshezy2.com', 'yeshezy.cc', 'yeshezy.sbs', 'yeshezy.xyz', 'yeshezy.cfd']},
  defaultFeed: 'home',
  settings: [{
    key: 'mirror',
    label: '访问线路',
    type: 'select',
    default: 'auto',
    values: [{value: 'auto', label: '自动选择'}].concat(HOSTS.map(host => ({value: host, label: host.replace('https://', '')}))),
  }],
  onSettingsChanged() { resetMirrorState(); },
  feeds: FEEDS.map(feed => {
    const row = {key: feed.key, label: feed.label};
    if (feed.subs) {
      const values = feed.subs.map(sub => ({value: sub.id, label: sub.label}));
      row.options = [{
        key: 'cat', label: '分类', type: 'select',
        default: feed.defaultCat || 'all',
        values: feed.defaultCat ? values : [{value: 'all', label: '全部'}].concat(values),
      }];
    }
    return row;
  }),

  async feed(key, request = {}) {
    const base = FEEDS.find(row => row.key === key) || FEEDS[0];
    const feed = resolveFeed(base, request.options);
    const page = Math.max(1, Math.floor(Number(request.page) || 1));
    const {html, host} = await fetchFeedPage(this, feed, page);
    const doc = Park.html.parse(html);
    const items = [];
    const seen = new Set();
    // 新版前端的列表：a.module-poster-item，链接 /play/{id}/{源}/{集}.html。
    if (doc.querySelector('a.module-poster-item')) {
      doc.querySelectorAll('a.module-poster-item').forEach(node => {
        const href = String(node.getAttribute('href') || '');
        const hit = /\/play\/(\d+)\//.exec(href);
        if (!hit) return;
        const img = node.querySelector('img');
        const title = String(node.getAttribute('title') || textOf(node.querySelector('.module-poster-item-title')) || '').trim() || hit[1];
        const metas = Array.from(node.querySelectorAll('.module-poster-time-info span')).map(textOf).filter(Boolean);
        const item = {
          id: hit[1],
          title,
          subtitle: [textOf(node.querySelector('.type')), textOf(node.querySelector('.time')) || metas[0]].filter(Boolean).join(' · '),
          cover: imageUrl(host, img ? String(img.getAttribute('src') || img.getAttribute('data-src') || '') : ''),
          coverAspect: 16 / 9,
          mediaKind: 'video',
          url: (frontHost || FRONT_HOSTS[0]) + '/play/' + hit[1] + '/1/1.html',
          uploaded: dayOf(metas[0] || ''),
        };
        const dedupe = item.mediaKind + ':' + item.id;
        if (seen.has(dedupe)) return;
        seen.add(dedupe);
        items.push(item);
      });
      const tip = textOf(doc.querySelector('.page_tip'));
      const now = /当前\s*(\d+)\s*\/\s*(\d+)/.exec(tip);
      const sum = /共\s*(\d+)\s*条/.exec(tip);
      markListed(this, items, 'front');
      return pageResult(items, page, {
        total: sum ? Number(sum[1]) : 0,
        hasNext: now ? Number(now[1]) < Number(now[2]) : Boolean(doc.querySelector('.page-next')),
      });
    }
    // 「按分类名筛选」的页面结构和搜索结果一致（.search .row），单独解析。
    if (feed.q) {
      doc.querySelectorAll('.search .row').forEach(node => {
        const item = searchItem(host, node);
        if (!item) return;
        const dedupe = item.mediaKind + ':' + item.id;
        if (seen.has(dedupe)) return;
        seen.add(dedupe);
        items.push(item);
      });
      markListed(this, items, 'legacy');
      return pageResult(items, page, parsePager(doc, page));
    }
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
    markListed(this, items, 'legacy');
    if (!feed.route) return {items, page: 1, hasNext: false};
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
    markListed(this, items, 'legacy');
    return pageResult(items, page, parsePager(doc, page));
  },

  async detail(id, preview) {
    const entry = await detailOf(this, id, preview);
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
