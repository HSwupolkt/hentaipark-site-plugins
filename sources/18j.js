(function () {
'use strict';

// 18J 当前线路：18j.lat 的 /zzz/ 入口，MacCMS 结构（/index.php/vod/...）。
// 旧 18j.tv 的 /v/<id>/ 路由已下线，这里保留旧链接识别但统一请求新站。
const SITE_ORIGIN = 'https://xn--b8-7t8d.18j.lat';
const BASE_PATH = '/zzz';
const BASE = SITE_ORIGIN + BASE_PATH;
const MIRRORS = [SITE_ORIGIN, 'https://www.18j.lat'];
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const FEEDS = [
  {key: 'new', label: '最近更新', path: BASE_PATH + '/index.php/vod/type/id/190.html'},
  {key: 'cn', label: '国产主播', path: BASE_PATH + '/index.php/vod/type/id/152.html'},
  {key: 'jp', label: '日韩无码', path: BASE_PATH + '/index.php/vod/type/id/151.html'},
  {key: 'us', label: '欧美劲爆', path: BASE_PATH + '/index.php/vod/type/id/154.html'},
  {key: 'ethics', label: '伦理影片', path: BASE_PATH + '/index.php/vod/type/id/157.html'},
  {key: 'anime', label: '成人动漫', path: BASE_PATH + '/index.php/vod/type/id/155.html'},
  {key: 'other', label: '吃瓜黑料', path: BASE_PATH + '/index.php/vod/type/id/172.html'},
];
let activeOrigin = SITE_ORIGIN;

function textOf(node) {
  return node ? String(Park.html.text(node) || '').replace(/\s+/g, ' ').trim() : '';
}
function isSiteHost(hostname) {
  return /(^|\.)18j\.(lat|tv)$/i.test(String(hostname || ''));
}
function switchSiteOrigin(url) {
  try {
    const parsed = new URL(url);
    if (isSiteHost(parsed.hostname)) {
      const origin = new URL(activeOrigin);
      parsed.protocol = 'https:';
      parsed.hostname = origin.hostname;
      parsed.port = '';
    }
    return parsed.href;
  } catch (_) { return ''; }
}
function absolute(value) {
  let text = String(value || '').trim().replace(/&amp;/g, '&').replace(/^`+|`+$/g, '');
  if (!text || /^(?:data:|javascript:|blob:|about:)/i.test(text)) return '';
  if (text.startsWith('//')) text = 'https:' + text;
  if (/^http:\/\//i.test(text)) text = text.replace(/^http:/i, 'https:');
  if (/^https:\/\//i.test(text)) return switchSiteOrigin(text);
  if (text.startsWith('/')) {
    if (text.startsWith(BASE_PATH + '/') || text === BASE_PATH) return activeOrigin + text;
    return activeOrigin + BASE_PATH + text;
  }
  return activeOrigin + BASE_PATH + '/' + text;
}
function imageUrl(value) {
  const href = absolute(value);
  if (!href) return '';
  try {
    const url = new URL(href);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return '';
    if (/^(?:localhost|127\.|0\.0\.0\.0|\[::1\])$/i.test(url.hostname)) return '';
    if (/(?:^|\/)(?:blank|spacer|placeholder|loading|load)\.(?:gif|png|svg)(?:$|[?#])/i.test(url.pathname)) return '';
    return url.href;
  } catch (_) { return ''; }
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
function idOf(href) {
  let m = /\/vod\/detail\/id\/(\d+)\.html/i.exec(String(href || ''));
  if (m) return m[1];
  m = /\/v\/(\d+)(?:-\d+-\d+)?\/?/.exec(String(href || ''));
  return m ? m[1] : '';
}
function episodeOf(href) {
  const m = /\/vod\/play\/id\/(\d+)\/sid\/(\d+)\/nid\/(\d+)\.html/i.exec(String(href || ''));
  return m ? (m[1] + '-' + m[2] + '-' + m[3]) : '';
}
function cardOf(box, link) {
  if (!link) return null;
  const id = idOf(link.getAttribute('href'));
  if (!id) return null;
  const img = box.querySelector('figure img, img');
  const title = String(link.getAttribute('title') || textOf(box.querySelector('cite, h3, h2, .title')) || (img && img.getAttribute('alt')) || '').trim();
  if (!title) return null;
  return {
    id,
    title,
    subtitle: textOf(box.querySelector('.pic-tag-b, .duration, .video-tag')),
    cover: imageOf(box),
    coverAspect: 16 / 9,
    mediaKind: 'video',
    url: activeOrigin + BASE_PATH + '/index.php/vod/detail/id/' + id + '.html',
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
  doc.querySelectorAll('.video-grid .video-card, article.video-card').forEach(box => {
    add(box, box.querySelector('a[href*="/vod/detail/id/"]'));
  });
  if (!out.length) {
    doc.querySelectorAll('a[href*="/vod/detail/id/"]').forEach(link => {
      const box = link.closest('article, li, .video-card, .public-list-box, .module-item, div');
      if (box && box.querySelector('img')) add(box, link);
    });
  }
  return out;
}
function pageOf(value) { return Math.max(1, Math.floor(Number(value) || 1)); }
function pagePath(feed, page) {
  if (page <= 1) return feed.path;
  return feed.path + (feed.path.indexOf('?') >= 0 ? '&' : '?') + 'page=' + page;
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
  const index = source.indexOf('{', start.index);
  if (index < 0) return '';
  let depth = 0, quote = '', escaped = false;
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
      const url = decodeMediaUrl(data && (data.url || data.video || data.src), data && data.encrypt);
      if (url) return url;
    } catch (_) {}
  }
  let m = /https?:\\?\/\\?\/[^\s"'<>\\]+?(?:\.m3u8|m3u8\.php|\.mp4)[^\s"'<>\\]*/i.exec(text);
  return m ? decodeMediaUrl(m[0]) : '';
}
function formatOf(url) {
  const value = String(url || '').split('#')[0];
  if (/\.m3u8(?:$|[?#])|m3u8\.php/i.test(value)) return 'hls';
  if (/\.mp4(?:$|[?#])/i.test(value)) return 'mp4';
  return undefined;
}
// 播放端只认媒体清单：主清单（#EXT-X-STREAM-INF）会被判为不支持的格式，
// 所以这里把主清单解析成具体的媒体清单地址；探测失败一律回退原地址。
async function mediaListOf(app, url, referer) {
  const text = await fetchText(app, url, referer);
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
function canSwitch(error) {
  if (!error) return false;
  if (['NETWORK', 'TIMEOUT', 'CONNECT_TIMEOUT', 'RECEIVE_TIMEOUT', 'SEND_TIMEOUT', 'DNS', 'CONNECTION', 'RESPONSE_STREAM'].includes(String(error.code || ''))) return true;
  return String(error.code || '') === 'HTTP' && ([403, 410, 429, 466].includes(Number(error.status)) || Number(error.status) >= 500);
}
function confirmError(error, home) {
  if (error && error.code === 'CONFIRM_REQUIRED') {
    return Park.error('CLOUDFLARE', '站点验证暂未完成', {url: home || BASE + '/'});
  }
  return null;
}
function httpStatusError(error, home, path) {
  if (!error || String(error.code || '') !== 'HTTP') return null;
  const status = Number(error.status);
  if (status === 410) {
    if (/vod\/detail|\/v\//.test(path)) return Park.error('NOT_FOUND', '内容已下架（HTTP 410）');
    return Park.error('NETWORK', '分类页已失效（HTTP 410），请切换线路或稍后重试');
  }
  if (status === 403 || status === 466) return Park.error('CLOUDFLARE', '站点拒绝访问（HTTP 403），请在应用内完成验证后重试', {url: home || BASE + '/'});
  return null;
}
async function getHtml(app, path) {
  let lastError = null;
  for (const origin of MIRRORS) {
    try {
      let html = await app.http.text(origin + path, {
        timeout: 20000,
        headers: {'User-Agent': UA, Referer: origin + BASE_PATH + '/', Accept: 'text/html,application/xhtml+xml'},
      });
      if (!html || html.length < 80) throw Park.error('PARSE', '站点返回内容为空');
      if (/Just a moment|cf-chl|Attention Required|验证您是人类|安全验证|人机验证|_cf_chl_opt/i.test(html.slice(0, 65536))) {
        throw Park.error('CLOUDFLARE', '站点要求人机验证', {url: origin + BASE_PATH + '/'});
      }
      if (/upstream connect error|请求被禁止访问|Access denied/i.test(html.slice(0, 2000))) throw Park.error('NETWORK', '站点暂时无法访问');
      // 发布页只放一个跳转按钮时，跟随到真实线路，不要把跳转页当空列表。
      if (!/video-card|video-grid|detail-card/i.test(html)) {
        const jump = /https:\/\/xn--b8-7t8d\.18j\.lat\/zzz\//i.exec(html);
        if (jump) {
          const target = 'https://xn--b8-7t8d.18j.lat';
          html = await app.http.text(target + path, {
            timeout: 20000,
            headers: {'User-Agent': UA, Referer: target + BASE_PATH + '/', Accept: 'text/html,application/xhtml+xml'},
          });
          if (!html || html.length < 80) throw Park.error('PARSE', '站点返回内容为空');
          activeOrigin = target;
          return html;
        }
      }
      activeOrigin = origin;
      if (app.store && typeof app.store.set === 'function') app.store.set('18j:mirror', origin);
      return html;
    } catch (error) {
      const confirmed = confirmError(error, BASE + '/');
      if (confirmed) throw confirmed;
      lastError = error;
      if (!canSwitch(error)) throw error;
    }
  }
  const mapped = httpStatusError(lastError, BASE + '/', path);
  if (mapped) throw mapped;
  if (lastError && lastError.code) throw lastError;
  throw Park.error('NETWORK', '网络连接失败，请稍后重试');
}
async function listOf(app, path) {
  const doc = Park.html.parse(await getHtml(app, path));
  const items = cardsOf(doc);
  return {items, hasNext: items.length >= 20};
}

// 客户端 HLS 解析器对点播清单很挑：遇到 #EXT-X-DISCONTINUITY、#EXT-X-MAP 等标签会直接判为
// “HLS 使用了不支持的媒体格式”，主清单（#EXT-X-STREAM-INF）更是直接拒绝。站点又常把不同日期的
// 分片拼进同一份清单，密钥还挂在非 443 端口（应用只放行 443）。所以这里在插件侧把清单重写成
// 绝对地址、去掉不连续标记，并把 443 上取得到的密钥随清单一起交给播放器。
// 先不带 Referer 取一次：浏览器传输不允许自定义 Referer，带上会被直接拒绝；
// 取不到再带 Referer（部分 CDN 只在有来源时放行）。
async function fetchText(app, url, referer) {
  const attempts = [{}, {Referer: referer}];
  for (const headers of attempts) {
    try {
      const text = String(await app.http.text(url, {timeout: 20000, headers}) || '');
      if (text) return text;
    } catch (_) {}
  }
  return '';
}
async function fetchKey(app, url, referer) {
  for (const headers of [{}, {Referer: referer}]) {
    try {
      const res = await app.http.request({url, timeout: 15000, responseType: 'base64', headers});
      const body = String((res && res.body) || '').replace(/\s+/g, '');
      if (/^[A-Za-z0-9+/]{22}==$/.test(body)) return body;
    } catch (_) {}
  }
  return '';
}
// 分片和密钥常被塞到非 443 端口；应用只放行 443，这里换成清单同域名的 443 同路径镜像。
function mirrorAddress(absolute, base) {
  if (absolute.port && absolute.port !== '443') {
    try {
      return new URL(absolute.pathname + absolute.search, base);
    } catch (_) {
      return absolute;
    }
  }
  return absolute;
}
// 站点会把别的片源（贴片广告）用 #EXT-X-DISCONTINUITY 插进正片清单。客户端不认这个标签，
// 但单纯删标签会留下分辨率/采样率突变、时间戳回跳的拼接流，播到广告结束就报“媒体播放失败”。
// 所以按块切开，用分片路径前两段（日期/片名目录）作签名，整块丢掉与正片不同源的广告块。
function signatureOf(uris, base) {
  const counts = new Map();
  for (const raw of uris) {
    let absolute = null;
    try { absolute = new URL(raw, base); } catch (_) { continue; }
    const signature = absolute.pathname.split('/').filter(Boolean).slice(0, 2).join('/');
    counts.set(signature, (counts.get(signature) || 0) + 1);
  }
  let best = '';
  let bestCount = 0;
  for (const [signature, count] of counts) {
    if (count > bestCount) { best = signature; bestCount = count; }
  }
  return best;
}
function adFreeBlocks(lines, base) {
  const blocks = [{uris: [], duration: 0}];
  for (const line of lines) {
    if (/^#EXT-X-DISCONTINUITY/.test(line)) {
      blocks.push({uris: [], duration: 0});
      continue;
    }
    const block = blocks[blocks.length - 1];
    if (line.startsWith('#')) {
      const hit = /^#EXTINF:([\d.]+)/.exec(line);
      if (hit) block.duration += Number(hit[1]) || 0;
      continue;
    }
    block.uris.push(line);
  }
  if (blocks.length < 2) return null;
  const signatures = blocks.map(block => signatureOf(block.uris, base));
  const totals = new Map();
  blocks.forEach((block, index) => {
    totals.set(signatures[index], (totals.get(signatures[index]) || 0) + block.duration);
  });
  let program = '';
  let longest = -1;
  for (const [signature, total] of totals) {
    if (total > longest) { program = signature; longest = total; }
  }
  const keep = new Set();
  let all = 0;
  let kept = 0;
  blocks.forEach((block, index) => {
    all += block.duration;
    if (signatures[index] === program) { keep.add(index); kept += block.duration; }
  });
  // 目录结构不是“日期/片名”这种可判定形态时不猜，保持只删标签的旧行为。
  if (!keep.size || kept < all * 0.5) return null;
  return keep;
}
async function prepareHls(app, url, referer) {
  const text = await fetchText(app, url, referer);
  if (!text) return null;
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (!/^#EXTM3U$/i.test(String(lines[0] || ''))) return null;
  if (lines.some(line => /^#EXT-X-STREAM-INF:/.test(line))) return null;
  const body = lines.slice(1);
  const keep = adFreeBlocks(body, url);
  const out = ['#EXTM3U'];
  const keys = {};
  let ended = false;
  let block = 0;
  for (const line of body) {
    if (/^#EXT-X-DISCONTINUITY/.test(line)) { block += 1; continue; }
    // 广告块整块丢弃，但版本、目标时长、清单类型这类全局标签要留下。
    if (keep && !keep.has(block) && !/^#EXT-X-(?:VERSION|TARGETDURATION|PLAYLIST-TYPE|MEDIA-SEQUENCE|DISCONTINUITY-SEQUENCE|INDEPENDENT-SEGMENTS|START|ENDLIST)(?::|$)/.test(line)) continue;
    if (/^#EXT-X-(?:MAP|BYTERANGE|GAP|PART|PRELOAD-HINT|I-FRAMES-ONLY):?/.test(line)) return null;
    if (/^#EXT-X-KEY:/.test(line)) {
      const method = (/METHOD=([A-Z0-9-]+)/i.exec(line) || [])[1] || '';
      if (/^NONE$/i.test(method)) {
        out.push(line);
        continue;
      }
      const raw = (/URI="([^"]+)"/i.exec(line) || [])[1];
      if (!raw) return null;
      let absolute = null;
      try { absolute = new URL(raw, url); } catch (_) { return null; }
      let target = absolute.href;
      let encoded = '';
      if (!absolute.port || absolute.port === '443') encoded = await fetchKey(app, absolute.href, referer);
      if (!encoded) {
        // 密钥常同时镜像在清单本身的域名上，换到 443 再取一次。
        let mirror = null;
        try { mirror = new URL(absolute.pathname + absolute.search, url); } catch (_) {}
        if (mirror) {
          const retried = await fetchKey(app, mirror.href, referer);
          if (retried) {
            encoded = retried;
            target = mirror.href;
          }
        }
      }
      if (!encoded) return null;
      keys[target] = encoded;
      out.push(line.replace(raw, target));
      continue;
    }
    if (/^#EXT-X-ENDLIST$/i.test(line)) ended = true;
    if (line.startsWith('#')) {
      out.push(line);
      continue;
    }
    try {
      out.push(mirrorAddress(new URL(line, url), url).href);
    } catch (_) {
      return null;
    }
  }
  if (!ended) return null;
  const manifest = out.join('\n') + '\n';
  if (manifest.length > 2 * 1024 * 1024) return null;
  return {manifest, keys};
}

// 主清单抓不到时的兜底：18J 的媒体清单固定在 <目录>/hls/index.m3u8。
function variantCandidates(url) {
  const out = [];
  try {
    const parsed = new URL(url);
    const path = parsed.pathname.replace(/\/+$/, '');
    // 只对 <目录>/index.m3u8 形态按固定路径推导，避免把普通直链拼成不存在的地址。
    if (!path.endsWith('/index.m3u8')) return out;
    const dir = path.slice(0, -'/index.m3u8'.length);
    out.push(new URL(dir + '/hls/index.m3u8', parsed.origin).href);
    out.push(new URL(dir + '/index.m3u8', parsed.origin).href);
  } catch (_) {}
  return out;
}

Park.register({
  key: '18j',
  name: '18J.TV',
  version: '0.2.15',
  minAppVersion: '0.13.3',
  apiVersion: 2,
  type: 'video',
  category: 'adult',
  color: '#E53935',
  language: 'zh',
  homepage: BASE + '/',
  description: '18J.TV：国产、日韩、欧美、伦理、成人动漫与吃瓜分类，支持搜索、选集和原生 HLS 播放',
  domains: ['18j.lat', '18j.tv', 'xbp261111.top', 'xbv2608.com'],
  linkPatterns: ['18j\\.lat/zzz/index\\.php/vod/detail/id/(\\d+)\\.html', '18j\\.tv/v/(\\d+)(?:-\\d+-\\d+)?/'],
  idPattern: '^(\\d+)$',
  idExample: '255513',
  imageHeaders: {Referer: BASE + '/', 'User-Agent': UA},
  network: {
    mode: 'auto',
    vpnHint: true,
    headers: {'User-Agent': UA, Referer: BASE + '/', 'Accept-Language': 'zh-CN,zh;q=0.9'},
  },
  media: {mode: 'native', scope: 'session', origin: SITE_ORIGIN, referrerDomains: ['18j.lat', '18j.tv', 'xbp261111.top', 'xbv2608.com']},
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
    const page = pageOf(request.page);
    if (request.cursor && String(request.cursor).startsWith('/')) return listOf(this, String(request.cursor));
    return listOf(this, pagePath(feed, page));
  },

  async search(request = {}) {
    const keyword = String(request.keyword || '').trim();
    if (!keyword) return {items: [], page: 1, hasNext: false};
    const page = pageOf(request.page);
    const path = BASE_PATH + '/index.php/vod/search.html?wd=' + encodeURIComponent(keyword) + (page > 1 ? '&page=' + page : '');
    return listOf(this, path);
  },

  async detail(id) {
    const value = String(id || '').trim();
    if (!/^\d+$/.test(value)) throw Park.error('NOT_FOUND', '视频不存在或已下架');
    const path = BASE_PATH + '/index.php/vod/detail/id/' + value + '.html';
    const html = await getHtml(this, path);
    const doc = Park.html.parse(html);
    const h1 = doc.querySelector('.detail-copy h1, .detail-section h1, .section-title h3, h1');
    const ogTitle = doc.querySelector('meta[property="og:title"]');
    let title = textOf(h1) || (ogTitle ? String(ogTitle.getAttribute('content') || '').trim() : '');
    title = title.replace(/\s*[-|]\s*(?:在线秒播放|18J\.TV)\s*$/i, '').trim() || value;
    const ogImage = doc.querySelector('meta[property="og:image"]');
    const coverImg = doc.querySelector('.detail-poster img, .detail-card img');
    const desc = doc.querySelector('.detail-desc, meta[property="og:description"], meta[name="description"]');
    const chapters = [];
    doc.querySelectorAll('.play-line').forEach(line => {
      const lineName = textOf(line.querySelector('h3')) || '播放';
      line.querySelectorAll('a[href*="/vod/play/"]').forEach(a => {
        const ep = episodeOf(a.getAttribute('href'));
        if (!ep || chapters.some(row => row.id === ep)) return;
        chapters.push({id: ep, title: textOf(a) || lineName});
      });
    });
    if (!chapters.length) chapters.push({id: value + '-1-1', title: '播放'});
    return {
      id: value,
      title,
      subtitle: chapters.length > 1 ? chapters.length + ' 集' : '18J.TV',
      cover: coverImg ? imageOf(coverImg.parentElement || coverImg) : (ogImage ? imageUrl(ogImage.getAttribute('content')) : ''),
      coverAspect: 16 / 9,
      mediaKind: 'video',
      language: 'zh',
      description: desc ? String(desc.getAttribute('content') || textOf(desc)).trim() : '',
      url: activeOrigin + path,
      chapters: chapters.length > 1 ? chapters : null,
      ...(chapters.length === 1 ? {singleChapterId: chapters[0].id} : {}),
    };
  },

  async videos(id, episodeId) {
    const value = String(id || '').trim();
    if (!/^\d+$/.test(value)) throw Park.error('NOT_FOUND', '视频不存在或已下架');
    let ep = String(episodeId == null ? '' : episodeId);
    if (!/^\d+-\d+-\d+$/.test(ep)) ep = value + '-1-1';
    const parts = ep.split('-');
    const path = BASE_PATH + '/index.php/vod/play/id/' + parts[0] + '/sid/' + parts[1] + '/nid/' + parts[2] + '.html';
    const html = await getHtml(this, path);
    let url = mediaOf(html);
    if (!url) throw Park.error('UNSUPPORTED', '该集没有可用的直链播放地址');
    const format = formatOf(url);
    const referer = activeOrigin + BASE_PATH + '/';
    if (format === 'hls') {
      const resolved = await mediaListOf(this, url, referer);
      if (resolved) url = resolved;
      let prepared = await prepareHls(this, url, referer);
      if (!prepared) {
        // 主清单/媒体清单抓取失败时按固定路径推导，至少把媒体清单直接交给播放器。
        for (const candidate of variantCandidates(url)) {
          const retried = await prepareHls(this, candidate, referer);
          if (retried && retried.manifest) {
            url = candidate;
            prepared = retried;
            break;
          }
          if (!resolved && candidate.endsWith('/hls/index.m3u8')) url = candidate;
        }
      }
      if (!prepared && typeof this.log === 'function') {
        // 抓不到/改不了清单时记一条诊断，应用日志里能看出是插件侧取数失败还是播放端问题。
        this.log({code: 'PARSE', reason: 'hls_manifest_unavailable', action: 'return_plain_url'});
      }
      if (prepared && prepared.manifest) {
        return [{
          url,
          label: '原画',
          preferred: true,
          format,
          // 清单已在插件侧改写：去掉播放器拒绝的 #EXT-X-DISCONTINUITY，分片换成绝对地址。
          hls: {manifest: prepared.manifest, keys: prepared.keys},
          headers: {Referer: referer},
        }];
      }
    }
    return [{
      url,
      label: '原画',
      preferred: true,
      ...(format ? {format} : {}),
      // 播放器只接受 referer/origin/accept/accept-language，带 User-Agent 会被判为不允许的请求头。
      headers: {Referer: referer},
    }];
  },
});
})();
