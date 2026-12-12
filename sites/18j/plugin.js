(function () {
'use strict';

// 18J.TV：详情 /voddetail/<id>/，播放 /v/<id>-<sid>-<nid>/。
// 播放页有 player_aaaa 或 const source = "...m3u8"；列表卡片 .box / li.dr-card。
const BASE = 'https://18j.tv';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const FEEDS = [
  {key: 'new', label: '最新', path: '/label/new/'},
  {key: 'short', label: '短视频', path: '/t/9/'},
  {key: 'ai', label: 'AI短剧', path: '/t/36/'},
  {key: 'hot', label: '热门', path: '/label/hot/by/time/'},
  {key: 'day', label: '日榜', path: '/label/hot/by/hits_day/'},
  {key: 'week', label: '周榜', path: '/label/hot/by/hits_week/'},
  {key: 'month', label: '月榜', path: '/label/hot/by/hits_month/'},
  {key: 'cn', label: '国产', path: '/t/1/'},
  {key: 'jp', label: '日韩', path: '/t/2/'},
  {key: 'us', label: '欧美', path: '/t/3/'},
  {key: 'ethics', label: '伦理', path: '/t/4/'},
  {key: 'anime', label: '动漫', path: '/t/16/'},
  {key: 'other', label: '另类', path: '/t/39/'},
];

function textOf(node) {
  return node ? String(Park.html.text(node) || '').replace(/\s+/g, ' ').trim() : '';
}
function abs(value) {
  let s = String(value || '').trim().replace(/&amp;/g, '&');
  if (!s) return '';
  if (s.startsWith('//')) return 'https:' + s;
  if (/^https?:\/\//i.test(s)) return s;
  return BASE + (s.charAt(0) === '/' ? s : '/' + s);
}
function pageOf(value) {
  return Math.max(1, Math.floor(Number(value) || 1));
}
function idOf(href) {
  let m = /\/v\/(\d+)(?:-\d+-\d+)?\//.exec(String(href || ''));
  if (m) return m[1];
  m = /\/voddetail\/(\d+)\//.exec(String(href || ''));
  return m ? m[1] : '';
}
function cardOf(box, link) {
  const id = idOf(link && link.getAttribute('href'));
  if (!id) return null;
  const titleNode = box.querySelector('.title, .dr-card__name, .vodlist_title a, .name');
  const title = String((link && link.getAttribute('title')) || textOf(titleNode) || textOf(link)).trim();
  if (!title) return null;
  const img = box.querySelector('img');
  const cover = img ? (img.getAttribute('data-src') || img.getAttribute('data-original') || img.getAttribute('src') || '') : '';
  const badge = textOf(box.querySelector('.vodlist_img span, .dr-card__rm, .pic-text, .duration'));
  return {
    id,
    title,
    subtitle: badge,
    cover: abs(cover),
    coverAspect: 1.33,
    mediaKind: 'video',
    url: BASE + '/voddetail/' + id + '/',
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
  doc.querySelectorAll('div.box, li.dr-card, .vodlist_item, .public-list-box, .module-item').forEach(box => {
    add(box, box.querySelector('a[href*="/v/"], a[href*="/voddetail/"]'));
  });
  if (!out.length) {
    doc.querySelectorAll('a[href*="/v/"], a[href*="/voddetail/"]').forEach(link => {
      add(link.closest('div,li,article') || link.parentElement, link);
    });
  }
  return out;
}
function nextCursor(doc) {
  const a = doc.querySelector('a[aria-label="下一页"], a.next, .pagination a:last-child');
  const href = a ? String(a.getAttribute('href') || '') : '';
  return href.startsWith('/') ? href.replace(/&amp;/g, '&') : '';
}
function hasNext(doc, items) {
  return Boolean(nextCursor(doc)) && items.length > 0;
}
function mediaOf(html) {
  let m = /var\s+player_aaaa\s*=\s*(\{[\s\S]*?\})\s*<\/script>/.exec(html);
  if (m) {
    try {
      const data = JSON.parse(m[1]);
      if (data && typeof data.url === 'string' && /^https?:\/\//i.test(data.url)) return data.url;
    } catch (_) {}
  }
  m = /const\s+source\s*=\s*["']([^"']+)["']/.exec(html);
  if (m && /^https?:\/\//i.test(m[1])) return m[1];
  m = /https?:\\?\/\\?\/[^\s"'<>\\]+?(?:\.m3u8|\.mp4)[^\s"'<>\\]*/i.exec(html);
  return m ? m[0].replace(/\\\//g, '/') : '';
}
function formatOf(url) {
  return /\.m3u8(?:$|\?)|\/hls\//i.test(url) ? 'hls' : undefined;
}
async function getHtml(app, path) {
  let html;
  try {
    html = await app.http.text(BASE + path, {
      timeout: 20000,
      headers: {'User-Agent': UA, Referer: BASE + '/', Accept: 'text/html,application/xhtml+xml'},
    });
  } catch (error) {
    if (error && error.code === 'NOT_FOUND') throw Park.error('NOT_FOUND', '视频不存在或已下架');
    throw Park.error('NETWORK', '网络连接失败，请稍后重试');
  }
  if (!html || html.length < 80) throw Park.error('PARSE', '站点返回内容为空');
  return html;
}
async function listOf(app, path) {
  const doc = Park.html.parse(await getHtml(app, path));
  const items = cardsOf(doc);
  const cursor = nextCursor(doc);
  return {items, hasNext: Boolean(cursor) && items.length > 0, ...(cursor ? {cursor} : {})};
}

Park.register({
  key: '18j',
  name: '18J.TV',
  version: '0.2.0',
  minAppVersion: '0.13.3',
  apiVersion: 2,
  type: 'video',
  category: 'adult',
  color: '#E53935',
  language: 'zh',
  homepage: BASE,
  description: '18J.TV：最新、短视频、AI短剧、榜单与分类，支持搜索、短剧选集和浏览器 HLS 播放',
  domains: ['18j.tv', 'www.18j.tv'],
  linkPatterns: ['18j\\.tv/voddetail/(\\d+)/', '18j\\.tv/v/(\\d+)(?:-\\d+-\\d+)?/'],
  idPattern: '^(\\d+)$',
  idExample: '38205',
  imageHeaders: {Referer: BASE + '/', 'User-Agent': UA},
  network: {
    mode: 'auto',
    vpnHint: true,
    headers: {'User-Agent': UA, Referer: BASE + '/', 'Accept-Language': 'zh-CN,zh;q=0.9'},
  },
  media: {mode: 'browser', scope: 'session', origin: BASE},
  defaultFeed: 'new',
  feeds: FEEDS.map(feed => ({key: feed.key, label: feed.label})),
  searchHint: '搜索视频标题、演员或标签；支持短剧多集',

  async feed(key, request = {}) {
    const feed = FEEDS.find(row => row.key === key) || FEEDS[0];
    if (request.cursor && String(request.cursor).startsWith('/')) {
      return listOf(this, String(request.cursor));
    }
    return listOf(this, feed.path);
  },

  async search(request = {}) {
    const keyword = String(request.keyword || '').trim();
    if (!keyword) return {items: [], page: 1, hasNext: false};
    if (request.cursor && String(request.cursor).startsWith('/')) {
      return listOf(this, String(request.cursor));
    }
    const enc = encodeURIComponent(keyword);
    const movie = await listOf(this, '/s/ch/movie/wd/' + enc + '/');
    let items = movie.items;
    try {
      const drama = await listOf(this, '/s/ch/drama/wd/' + enc + '/');
      const seen = new Set(items.map(item => item.id));
      items = items.concat(drama.items.filter(item => !seen.has(item.id)));
    } catch (_) {}
    const page = pageOf(request.page);
    return {items, page, hasNext: Boolean(movie.cursor) && items.length > 0, ...(movie.cursor ? {cursor: movie.cursor} : {})};
  },

  async detail(id) {
    const value = String(id || '').trim();
    if (!/^\d+$/.test(value)) throw Park.error('NOT_FOUND', '视频不存在或已下架');
    const html = await getHtml(this, '/voddetail/' + value + '/');
    const doc = Park.html.parse(html);
    const h1 = doc.querySelector('h1');
    const ogTitle = doc.querySelector('meta[property="og:title"]');
    let title = textOf(h1) || (ogTitle ? String(ogTitle.getAttribute('content') || '').trim() : '');
    title = title.replace(/\s*-\s*18J\.TV\s*$/i, '').trim() || value;
    const ogImage = doc.querySelector('meta[property="og:image"]');
    const ogDesc = doc.querySelector('meta[property="og:description"]');
    const chapters = [];
    doc.querySelectorAll('.eps-group a.ep, a.ep[href*="/v/"]').forEach(a => {
      const m = /\/v\/(\d+-\d+-\d+)\//.exec(String(a.getAttribute('href') || ''));
      if (!m) return;
      const epId = m[1];
      if (chapters.some(row => row.id === epId)) return;
      chapters.push({id: epId, title: textOf(a) || ('第' + (chapters.length + 1) + '集')});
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
      cover: ogImage ? abs(ogImage.getAttribute('content')) : '',
      coverAspect: 1.33,
      mediaKind: 'video',
      language: 'zh',
      description: ogDesc ? String(ogDesc.getAttribute('content') || '').trim() : '',
      url: BASE + '/voddetail/' + value + '/',
      tags: tags.length ? [{namespace: 'tag', label: '标签', tags: tags.slice(0, 20).map(name => ({name, keyword: name}))}] : [],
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
    const html = await getHtml(this, '/v/' + ep + '/');
    const url = mediaOf(html);
    if (!url || !/^https:\/\//i.test(url)) throw Park.error('UNSUPPORTED', '该集没有可用的直链播放地址');
    const format = formatOf(url);
    return [{url, label: '原画', preferred: true, ...(format ? {format} : {})}];
  },
});
})();
