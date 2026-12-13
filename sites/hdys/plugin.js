(function () {
'use strict';

// 列表 /vodtype/<slug>.html，详情 /voddetail<id>.html，播放 /vodplay/<id>-<sid>-<nid>.html。
// 站点会轮换镜像，插件在主域不可用时尝试同源镜像 hd.huaduzy.com。
const BASES = ['https://hd.huaduys.org', 'https://hd.huaduzy.com'];
const PAGE_ORIGIN = BASES[0];
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const FEEDS = [
  {key: 'latest', label: '最新', path: '/'},
  {key: 'cn', label: '国产', path: '/vodtype/guochan.html'},
  {key: 'sub', label: '中文字幕', path: '/vodtype/zhongwenzimu.html'},
  {key: 'nosub', label: '无字幕', path: '/vodtype/wuzimu.html'},
  {key: 'anime', label: '动漫', path: '/vodtype/dongman.html'},
  {key: 'west', label: '欧美', path: '/vodtype/oumei.html'},
];

function textOf(node) {
  return node ? String(Park.html.text(node) || '').replace(/\s+/g, ' ').trim() : '';
}
function abs(value) {
  let s = String(value || '').trim();
  if (!s) return '';
  if (s.startsWith('//')) return 'https:' + s;
  if (/^https?:\/\//i.test(s)) return s;
  return PAGE_ORIGIN + (s.charAt(0) === '/' ? s : '/' + s);
}
function pageOf(value) {
  return Math.max(1, Math.floor(Number(value) || 1));
}
function detailId(href) {
  const m = /\/voddetail\/?(\d+)\.html/.exec(String(href || ''));
  return m ? m[1] : '';
}
function playId(href) {
  const m = /\/vodplay\/(\d+-\d+-\d+)\.html/.exec(String(href || ''));
  return m ? m[1] : '';
}
function cardOf(box) {
  const link = box.querySelector('a[href*="/voddetail"], a[href*="/vodplay/"]');
  if (!link) return null;
  const id = detailId(link.getAttribute('href')) || (playId(link.getAttribute('href')) || '').split('-')[0];
  if (!id) return null;
  const title = String(link.getAttribute('title') || textOf(box.querySelector('.title a, h3.title a, .stui-vodlist__detail .title')) || '').trim();
  if (!title) return null;
  const img = box.querySelector('img');
  const cover = img ? (img.getAttribute('data-original') || img.getAttribute('data-src') || img.getAttribute('src') || '') : '';
  const duration = textOf(box.querySelector('.pic-tag-b'));
  return {
    id,
    title,
    subtitle: duration,
    cover: abs(cover),
    coverAspect: 1.5,
    mediaKind: 'video',
    url: PAGE_ORIGIN + '/voddetail' + id + '.html',
  };
}
function cardsOf(doc) {
  const out = [];
  const seen = new Set();
  doc.querySelectorAll('.stui-vodlist__box, .stui-vodlist__item, li').forEach(box => {
    const item = cardOf(box);
    if (!item || seen.has(item.id)) return;
    seen.add(item.id);
    out.push(item);
  });
  return out;
}
function hasNextPage(doc) {
  return Array.from(doc.querySelectorAll('a')).some(a => {
    const label = textOf(a);
    const cls = String(a.getAttribute('class') || '');
    return label === '下一页' || /next|page-next/i.test(cls);
  });
}
function pagePath(feed, page) {
  if (page <= 1) return feed.path;
  if (feed.key === 'latest') return '/vodshow/1--------' + page + '---.html';
  return feed.path.replace(/\.html$/, '/page/' + page + '.html');
}
function playerOf(html) {
  const text = String(html || '');
  const configs = [
    /(?:var|let|const|window\.)\s*player_aaaa\s*=\s*(\{[\s\S]*?\})\s*;?\s*<\/script>/,
    /(?:var|let|const|window\.)\s*MacPlayerConfig\s*=\s*(\{[\s\S]*?\})\s*;?\s*<\/script>/,
    /(?:var|let|const|window\.)\s*player_aaaa\s*=\s*(\{[\s\S]*?\})\s*;?\s*(?:<\/script>|$)/,
  ];
  for (const pattern of configs) {
    const m = pattern.exec(text);
    if (!m) continue;
    try {
      const data = JSON.parse(m[1].replace(/\\\//g, '/'));
      if (data && (data.url || data.video || data.src)) return data;
    } catch (_) {}
  }
  let m = /(?:const|let|var)\s+source\s*=\s*["']([^"']+)["']/.exec(text);
  if (m) return {url: m[1]};
  m = /["'](?:url|video|src|playUrl)["']\s*:\s*["']([^"']+\.(?:m3u8|mp4)[^"']*)["']/i.exec(text);
  if (m) return {url: m[1].replace(/\\\//g, '/')};
  m = /<video[^>]+src=["']([^"']+)["']/i.exec(text) || /<source[^>]+src=["']([^"']+)["']/i.exec(text);
  if (m) return {url: m[1].replace(/&amp;/g, '&')};
  return null;
}
function blockedPage(html) {
  const text = String(html || '');
  return /请求被禁止访问|Access denied|Just a moment|cf-chl|Cloudflare Ray ID|验证您是人类|安全验证|人机验证|403 Forbidden/i.test(text) ||
    (/<title>[^<]*(?:Cloudflare|Attention Required|Just a moment)/i.test(text));
}
function mirrorOrder(app) {
  const preferred = app && app.config ? String(app.config.domain || '') : '';
  if (preferred && preferred !== 'auto') return BASES.indexOf(preferred) >= 0 ? [preferred] : [PAGE_ORIGIN];
  const list = [];
  for (const base of [stored, PAGE_ORIGIN].concat(BASES)) {
    if (BASES.indexOf(base) >= 0 && list.indexOf(base) < 0) list.push(base);
  }
  return list.length ? list : BASES.slice();
}

async function getHtml(app, path) {
  let lastError = null;
  let sawBlock = false;
  let blockUrl = '';
  for (let attempt = 0; attempt < 3; attempt++) {
    for (const base of mirrorOrder(app)) {
      for (const mode of (attempt === 0 ? ['native'] : ['native', 'browser'])) {
        try {
          const html = await app.http.text(base + path, {
            timeout: 25000,
            mode,
            headers: {'User-Agent': UA, Referer: base + '/', Accept: 'text/html,application/xhtml+xml'},
          });
          if (html && html.length > 80 && !blockedPage(html)) {
            return html;
          }
          if (html && blockedPage(html)) { sawBlock = true; blockUrl = base + path; }
        } catch (error) {
          lastError = error;
          if (error && error.code === 'NOT_FOUND') continue;
          if (error && /CLOUDFLARE|CONFIRM_REQUIRED/i.test(String(error.code || ''))) { sawBlock = true; blockUrl = base + path; }
        }
      }
    }
    if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 700));
  }
  if (sawBlock) throw Park.error('CLOUDFLARE', '站点要求人机验证，请在应用内打开验证页后重试', {url: blockUrl});
  if (lastError && lastError.code === 'NOT_FOUND') throw Park.error('NOT_FOUND', '视频不存在或已下架');
  throw Park.error('NETWORK', '网络连接失败，请稍后重试');
}

Park.register({
  version: '0.2.1',
  minAppVersion: '0.13.3',
  apiVersion: 2,
  type: 'video',
  category: 'adult',
  color: '#43A047',
  language: 'zh',
  homepage: PAGE_ORIGIN,
  domains: ['huaduys.org', 'huaduzy.com'],
  linkPatterns: ['huadu(?:ys\\.org|zy\\.com)/voddetail/?(\\d+)\\.html', 'huadu(?:ys\\.org|zy\\.com)/vodplay/(\\d+)-\\d+-\\d+\\.html'],
  idPattern: '^(\\d+)$',
  idExample: '14460',
  imageHeaders: {Referer: PAGE_ORIGIN + '/', 'User-Agent': UA},
  network: {
    mode: 'auto',
    vpnHint: true,
    headers: {'User-Agent': UA, Referer: PAGE_ORIGIN + '/', 'Accept-Language': 'zh-CN,zh;q=0.9'},
  },
  media: {mode: 'browser', scope: 'session', origin: PAGE_ORIGIN},
  defaultFeed: 'latest',
  settings: [{
    key: 'domain',
    label: '访问线路',
    type: 'select',
    default: 'auto',
    values: [{value: 'auto', label: '自动选择'}].concat(BASES.map(base => ({value: base, label: base.replace('https://', '')}))),
  }],
  feeds: FEEDS.map(feed => ({key: feed.key, label: feed.label})),
  searchHint: '搜索片名、番号或演员',

  async feed(key, request = {}) {
    const feed = FEEDS.find(row => row.key === key) || FEEDS[0];
    const page = pageOf(request.page);
    const doc = Park.html.parse(await getHtml(this, pagePath(feed, page)));
    const items = cardsOf(doc);
    const next = items.length > 0 && (hasNextPage(doc) || items.length >= 20);
    return {items, page, hasNext: next, ...(next ? {cursor: String(page + 1)} : {})};
  },

  async search(request = {}) {
    const keyword = String(request.keyword || '').trim();
    const page = pageOf(request.page);
    if (!keyword) return {items: [], page: 1, hasNext: false};
    let path = '/vodsearch/-------------.html?wd=' + encodeURIComponent(keyword);
    if (page > 1) path += '&page=' + page;
    const doc = Park.html.parse(await getHtml(this, path));
    const items = cardsOf(doc);
    const next = items.length > 0 && (hasNextPage(doc) || items.length >= 20);
    return {items, page, hasNext: next, ...(next ? {cursor: String(page + 1)} : {})};
  },

  async detail(id) {
    const value = String(id || '').trim();
    if (!/^\d+$/.test(value)) throw Park.error('NOT_FOUND', '视频不存在或已下架');
    const html = await getHtml(this, '/voddetail' + value + '.html');
    const doc = Park.html.parse(html);
    let title = textOf(doc.querySelector('h1, .stui-pannel__head h1, .stui-content__detail h1'));
    if (!title) {
      const t = doc.querySelector('title');
      title = textOf(t).replace(/《|》/g, '').replace(/\s*[-|].*$/, '').trim();
    }
    if (!title) throw Park.error('NOT_FOUND', '视频不存在或已下架');
    const metaDesc = doc.querySelector('meta[name="description"]');
    const description = metaDesc ? String(metaDesc.getAttribute('content') || '').trim() : '';
    const coverNode = doc.querySelector('.stui-vodlist__thumb img[data-original], .stui-content__thumb img, .stui-vodlist__box img');
    const cover = coverNode ? (coverNode.getAttribute('data-original') || coverNode.getAttribute('data-src') || coverNode.getAttribute('src') || '') : '';
    const chapters = [];
    doc.querySelectorAll('.stui-content__playlist a[href*="/vodplay/"], a[href*="/vodplay/"]').forEach(a => {
      const ep = playId(a.getAttribute('href'));
      if (!ep || chapters.some(row => row.id === ep)) return;
      chapters.push({id: ep, title: textOf(a) || ('第' + (chapters.length + 1) + '集')});
    });
    if (!chapters.length) chapters.push({id: value + '-1-1', title: '播放'});
    const info = {};
    doc.querySelectorAll('.detail-item').forEach(row => {
      const label = textOf(row.querySelector('strong, .label-width'));
      const valueText = textOf(row.querySelector('span, .detail-content'));
      if (label && valueText) info[label.replace(/[:：]\s*$/, '')] = valueText;
    });
    const categoryNames = ['分类', '类型', '类别'];
    const category = categoryNames.map(name => info[name]).find(Boolean) || '';
    return {
      id: value,
      title,
      cover: abs(cover),
      coverAspect: 1.5,
      mediaKind: 'video',
      language: 'zh',
      description,
      url: PAGE_ORIGIN + '/voddetail' + value + '.html',
      ...(info['年份'] ? {publishedAt: info['年份']} : {}),
      chapters: chapters.length > 1 ? chapters : null,
      ...(chapters.length === 1 ? {singleChapterId: chapters[0].id} : {}),
    };
  },

  async videos(id, episodeId) {
    let ep = String(episodeId == null ? '' : episodeId);
    if (!/^\d+-\d+-\d+$/.test(ep)) {
      const value = String(id || '').trim();
      if (!/^\d+$/.test(value)) throw Park.error('NOT_FOUND', '视频不存在或已下架');
      ep = value + '-1-1';
    }
    const html = await getHtml(this, '/vodplay/' + ep + '.html');
    const data = playerOf(html);
    if (!data) throw Park.error('UNSUPPORTED', '播放页没有可读取的播放器配置');
    if (Number(data.encrypt) === 1) throw Park.error('UNSUPPORTED', '该视频播放地址已加密');
    let url = String(data.url || data.video || data.src || '').trim().replace(/&amp;/g, '&');
    if (url.startsWith('//')) url = 'https:' + url;
    else if (url.startsWith('/')) url = PAGE_ORIGIN + url;
    else if (/^http:\/\//i.test(url)) url = url.replace(/^http:/i, 'https:');
    if (!url || !/^https:\/\//i.test(url)) throw Park.error('UNSUPPORTED', '该视频没有可用的直链播放地址');
    return [{
      url,
      label: '原画',
      preferred: true,
      ...( /\.m3u8(?:$|\?)/i.test(url) ? {format: 'hls'} : {}),
    }];
  },

  async webVideo(id, episodeId) {
    let ep = String(episodeId == null ? '' : episodeId);
    if (!/^\d+-\d+-\d+$/.test(ep)) ep = String(id || '').trim() + '-1-1';
    return {
      url: PAGE_ORIGIN + '/vodplay/' + ep + '.html',
      navigationDomains: ['huaduys.org', 'huaduzy.com'],
      frameDomains: ['huaduys.org', 'huaduzy.com'],
    };
  },
});
})();
