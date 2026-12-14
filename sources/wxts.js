(function () {
'use strict';

// 无限臀山（wxts.wuxiants773.com）：MacCMS 视频站。
// 页面外层是 document.write(decodeURIComponent(atob(...)))，解析前必须先解包。
// 播放页 player_aaaa 直接给 m3u8；媒体可能落在第三方 CDN，必须用 native + session 逐跳授权，
// 不能声明成 browser（否则会报“媒体浏览器离开了站点声明的地址”）。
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
  let s = String(value || '').trim().replace(/&amp;/g, '&');
  if (!s) return '';
  if (s.startsWith('//')) s = 'https:' + s;
  if (/^http:\/\//i.test(s)) s = s.replace(/^http:/i, 'https:');
  if (/^https:\/\//i.test(s)) {
    try { return new URL(s).toString(); } catch (_) { return s; }
  }
  let url = BASE + (s.charAt(0) === '/' ? s : '/' + s);
  try { url = new URL(url).toString(); } catch (_) {}
  return url;
}
function imageUrl(value) {
  const raw = String(value || '').trim().replace(/^`+|`+$/g, '').replace(/&amp;/g, '&');
  if (!raw || /^(?:data:|javascript:|blob:|about:)/i.test(raw)) return '';
  if (/(?:^|\/)(?:blank|spacer|placeholder|loading|load)\.(?:gif|png|svg)(?:$|[?#])/i.test(raw)) return '';
  let url;
  try { url = new URL(raw, BASE + '/'); } catch (_) { return ''; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return '';
  if (/^(?:localhost|127\.|0\.0\.0\.0|\[::1\])$/i.test(url.hostname)) return '';
  // 该图床经常整域 503，同路径在 qfwyshwxsw.com 仍可用；换主域，不换路径。
  if (url.hostname === 'gikygdfzfnasktu.com') url.hostname = 'qfwyshwxsw.com';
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
function unwrap(html) {
  let s = String(html || '');
  for (let i = 0; i < 3; i++) {
    const m = /atob\(["']([^"']+)["']\)/.exec(s);
    if (!m) break;
    try {
      s = decodeURIComponent(atob(m[1]));
    } catch (_) {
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
  const cover = imageOf(box);
  return {
    id,
    title,
    subtitle: textOf(box.querySelector('.video-info p, p')),
    cover,
    coverAspect: 16 / 9,
    mediaKind: 'video',
    url: BASE + playPath(id),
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
  doc.querySelectorAll('li, .grid-item, .video-item').forEach(box => add(box, box.querySelector('a[href*="/vod/play/id/"]')));
  if (!out.length) {
    doc.querySelectorAll('a[href*="/vod/play/id/"]').forEach(link => add(link.closest('li,div,article') || link.parentElement, link));
  }
  return out;
}
function pagePath(feed, page) {
  if (feed.key === 'latest') return page > 1 ? '/index.php/vod/show/id/1/page/' + page + '.html' : '/';
  return page > 1
    ? '/index.php/vod/type/id/' + feed.tid + '/page/' + page + '.html'
    : '/index.php/vod/type/id/' + feed.tid + '.html';
}
function hasNextPage(doc) {
  return Array.from(doc.querySelectorAll('a')).some(a => {
    const label = textOf(a);
    const rel = String(a.getAttribute('rel') || '');
    return label === '下一页' || /next/i.test(rel) || /下一页|next/i.test(String(a.getAttribute('aria-label') || ''));
  });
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

function confirmError(error, home) {
  if (error && error.code === 'CONFIRM_REQUIRED') {
    return Park.error('CLOUDFLARE', '站点验证暂未完成', {url: home || ''});
  }
  return null;
}

async function getHtml(app, path) {
  let lastError = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const raw = await app.http.text(BASE + path, {
        timeout: 20000,
        headers: {'User-Agent': UA, Referer: BASE + '/', Accept: 'text/html,application/xhtml+xml'},
      });
      const html = unwrap(raw);
      if (html && /Just a moment|cf-chl|Attention Required|验证您是人类|安全验证|人机验证|_cf_chl_opt/i.test(html.slice(0, 65536))) {
        throw Park.error('CLOUDFLARE', '站点要求人机验证', {url: BASE + '/'});
      }
      if (html && html.length > 80 && !/upstream connect error|请求被禁止访问/i.test(html.slice(0, 2000))) return html;
      lastError = Park.error('NETWORK', '站点返回内容为空');
    } catch (error) {
      const confirmed = confirmError(error, BASE);
      if (confirmed) throw confirmed;
      lastError = error;
      if (error && error.code === 'NOT_FOUND' && !isDetailPath(path)) { lastError = Park.error('NETWORK', '分类页暂时无法读取'); continue; }
      if (error && error.code === 'NOT_FOUND') throw Park.error('NOT_FOUND', '视频不存在或已下架');
    }
    if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 700));
  }
  const statusMapped = httpStatusError(lastError, BASE, path);
  if (statusMapped) throw statusMapped;
  if (lastError && lastError.code) throw lastError;
  throw Park.error('NETWORK', '网络连接失败，请稍后重试');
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
function playerOf(html) {
  const raw = objectAfter(html, 'player_aaaa');
  if (!raw) return null;
  try {
    const data = JSON.parse(raw.replace(/\\\//g, '/'));
    if (data && (data.url || data.video || data.src)) return data;
  } catch (_) {}
  return null;
}
function mediaUrlOf(data) {
  let url = String((data && (data.url || data.video || data.src)) || '').trim().replace(/&amp;/g, '&').replace(/\\\//g, '/');
  if (!url) return '';
  if (Number(data && data.encrypt) > 0 && !/^https?:\/\//i.test(url)) {
    const attempts = [];
    try { attempts.push(decodeURIComponent(atob(url))); } catch (_) {}
    try { attempts.push(atob(url)); } catch (_) {}
    try { attempts.push(decodeURIComponent(url)); } catch (_) {}
    const hit = attempts.find(item => /^https?:\/\//i.test(String(item || '').trim()));
    if (hit) url = String(hit).trim();
  }
  if (url.startsWith('//')) url = 'https:' + url;
  else if (url.startsWith('/')) url = BASE + url;
  else if (/^http:\/\//i.test(url)) url = url.replace(/^http:/i, 'https:');
  return url;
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

Park.register({
  key: 'wxts',
  name: '无限臀山',
  version: '0.2.16',
  minAppVersion: '0.13.3',
  apiVersion: 2,
  type: 'video',
  category: 'adult',
  color: '#FB8C00',
  language: 'zh',
  homepage: BASE,
  description: '无限臀山：最新、分类、搜索与原生 HLS 播放',
  domains: ['wuxiants773.com', 'aoskkzzay.com'],
  linkPatterns: ['wuxiants773\\.com/index\\.php/vod/play/id/(\\d+)/sid/\\d+/nid/\\d+\\.html'],
  idPattern: '^(\\d+(?:-\\d+-\\d+)?)$',
  idExample: '643994-1-1',
  imageHeaders: {'User-Agent': UA},
  network: {
    mode: 'auto',
    vpnHint: true,
    headers: {'User-Agent': UA, Referer: BASE + '/', 'Accept-Language': 'zh-CN,zh;q=0.9'},
  },
  // 实际 HLS 在第三方 CDN，native + session 才能逐跳授权，browser 会拒绝越界导航。
  media: {mode: 'native', scope: 'session', origin: BASE, referrerDomains: ['wuxiants773.com']},
  defaultFeed: 'latest',
  feeds: FEEDS.map(feed => ({key: feed.key, label: feed.label})),
  searchHint: '搜索视频标题；也可直接粘贴播放页链接',

  async feed(key, request = {}) {
    const feed = FEEDS.find(row => row.key === key) || FEEDS[0];
    const page = pageOf(request.page);
    const doc = Park.html.parse(await getHtml(this, pagePath(feed, page)));
    const items = cardsOf(doc);
    const next = items.length > 0 && hasNextPage(doc);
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
    const next = items.length > 0 && hasNextPage(doc);
    return {items, page, hasNext: next, ...(next ? {cursor: String(page + 1)} : {})};
  },

  async detail(id) {
    const path = playPath(id);
    if (!path) throw Park.error('NOT_FOUND', '视频不存在或已下架');
    const html = await getHtml(this, path);
    const data = playerOf(html);
    if (!data) throw Park.error('UNSUPPORTED', '播放页没有可读取的播放器配置');
    const vod = data.vod_data || {};
    return {
      id: String(id),
      title: String(vod.vod_name || '').trim() || String(id),
      subtitle: String(vod.vod_class || '').trim(),
      cover: imageUrl(data.poster || ''),
      coverAspect: 16 / 9,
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
    let url = mediaUrlOf(data);
    if (!url || !/^https:\/\//i.test(url)) throw Park.error('UNSUPPORTED', '该视频没有可用的直链播放地址');
    if (/\.html?(?:$|[?#])|\/index\.php\/vod\//i.test(url)) throw Park.error('UNSUPPORTED', '该视频只提供网页播放器，请切换其他线路');
    const format = formatOf(url);
    const referer = BASE + '/';
    if (format === 'hls') {
      const resolved = await mediaListOf(this, url, referer);
      if (resolved) url = resolved;
      const prepared = await prepareHls(this, url, referer);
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
          // 清单已在插件侧改写，密钥换成同域名 443 镜像后随清单一起交给播放器。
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
