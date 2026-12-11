(function () {
'use strict';

// NiACG（niacg.com / Xpicvid）：EmpireCMS 图片站。
// 列表 /listinfo-<class>-<page>.html（站点页从 0 开始），详情 moehome/showinfo，
// 阅读 moeupup / showinfo-16，图片在 *.xunge.cyou CDN，需要站点 Referer。
const BASE = 'https://www.niacg.com';
const UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
const FEEDS = [
  {key: 'latest', label: '最新', classid: 9},
  {key: 'cos', label: 'COS', classid: 1},
  {key: 'cg', label: 'CG', classid: 2},
  {key: 'doujin', label: '本子', classid: 3},
  {key: 'set', label: '套图', classid: 4},
  {key: 'comic', label: '漫画', classid: 12},
  {key: 'jp', label: '日漫', classid: 14},
  {key: 'kr', label: '韩漫', classid: 15},
  {key: 'gallery', label: '画廊', classid: 22},
];
const CLASS_NAMES = {1: 'COS', 2: 'CG', 3: '本子', 4: '套图', 9: '最新', 12: '漫画', 14: '日漫', 15: '韩漫', 22: '画廊'};
const SERIES = new Set([14, 15]);
const IMAGE_CLASSES = new Set([1, 2, 3, 4, 9, 12, 14, 15, 22]);

function textOf(node) {
  if (node == null) return '';
  if (typeof node === 'string') return node.replace(/\s+/g, ' ').trim();
  return String(Park.html.text(node) || '').replace(/\s+/g, ' ').trim();
}
function abs(value) {
  let s = String(value || '').trim();
  if (!s) return '';
  if (s.startsWith('//')) return 'https:' + s;
  if (/^https?:\/\//i.test(s)) return s;
  return BASE + (s.charAt(0) === '/' ? s : '/' + s);
}
function absImage(value) {
  const s = String(value || '').trim();
  if (!s) return '';
  if (s.startsWith('//')) return 'https:' + s;
  if (/^https?:\/\//i.test(s)) return s;
  return BASE + (s.charAt(0) === '/' ? s : '/' + s);
}
function imageOf(node) {
  const img = node && (node.tagName && node.tagName.toLowerCase() === 'img' ? node : node.querySelector('img'));
  if (!img) return '';
  const src = img.getAttribute('data-src') || img.getAttribute('src') || '';
  if (!src || /imgloading|loading\.gif|\/skin\//i.test(src)) return '';
  return absImage(src);
}
function tokenOf(href) {
  const m = /\/((?:moehome|showinfo|moeupup)-\d+-\d+(?:-0)?)\.html/.exec(String(href || ''));
  return m ? m[1] : '';
}
function parsedToken(token) {
  const m = /^(moehome|showinfo|moeupup)-(\d+)-(\d+)(?:-0)?$/.exec(String(token || ''));
  return m ? {kind: m[1], classid: Number(m[2]), item: m[3], token: String(token)} : null;
}
function pagePath(classid, page) {
  const sitePage = Math.max(0, Math.floor(Number(page) || 1) - 1);
  return '/listinfo-' + classid + '-' + sitePage + '.html';
}
function pageValue(page) {
  return Math.max(1, Math.floor(Number(page) || 1));
}
function cardOf(row) {
  const link = row.querySelector('a[href*="/moehome-"], a[href*="/showinfo-"]');
  if (!link) return null;
  const href = String(link.getAttribute('href') || '');
  const token = tokenOf(href);
  if (!token) return null;
  const info = parsedToken(token);
  if (!info || !IMAGE_CLASSES.has(info.classid)) return null;
  const title = String(link.getAttribute('title') || textOf(row.querySelector('span.video-title')) || textOf(link)).trim();
  if (!title) return null;
  const tag = textOf(row.querySelector('.label-sub'));
  const cover = imageOf(row);
  return {
    id: token,
    title,
    subtitle: tag,
    cover,
    coverAspect: 0.71,
    mediaKind: 'comic',
    url: BASE + '/' + token + '.html',
  };
}
function cardsOf(doc) {
  const out = [];
  const seen = new Set();
  const rows = doc.querySelectorAll('.list-col, .list-col-item, .video-item, .pic-list .item, .list-item');
  const add = row => {
    const item = cardOf(row);
    if (!item || seen.has(item.id)) return;
    seen.add(item.id);
    out.push(item);
  };
  if (rows.length) rows.forEach(add);
  else doc.querySelectorAll('a[href*="/moehome-"], a[href*="/showinfo-"]').forEach(link => {
    const box = link.closest('div,li,article') || link.parentElement;
    if (box) add(box);
  });
  return out;
}
function hasNextPage(doc, page) {
  let max = page - 1;
  doc.querySelectorAll('a[href]').forEach(a => {
    const m = /\/(?:listinfo-\d+|tags-[^/]+)-(\d+)\.html/.exec(String(a.getAttribute('href') || ''));
    if (m) max = Math.max(max, Number(m[1]));
    if (textOf(a) === '下一页') max = Math.max(max, page);
  });
  return max >= page;
}
function tagsOf(doc) {
  const out = [];
  const seen = new Set();
  const meta = doc.querySelector('meta[name="keywords"]');
  const raw = meta ? String(meta.getAttribute('content') || '') : '';
  raw.split(/[,，]/).map(textOf).filter(Boolean).forEach(tag => {
    if (!seen.has(tag)) { seen.add(tag); out.push(tag); }
  });
  doc.querySelectorAll('a[href^="/tags-"]').forEach(a => {
    const tag = textOf(a);
    if (tag && !seen.has(tag)) { seen.add(tag); out.push(tag); }
  });
  return out.slice(0, 20);
}
function firstImage(doc) {
  const images = doc.querySelectorAll('img');
  for (const img of images) {
    const src = img.getAttribute('data-src') || img.getAttribute('src') || '';
    if (!src || /imgloading|\/skin\/|cat\.zhen\.si|chmsrv\.com|realsrv\.com|\/min\/slt\/|\/media\/categories\/|\/slthh\//i.test(src)) continue;
    if (!/xunge\.cyou/i.test(src)) continue;
    return absImage(src);
  }
  return '';
}
function introOf(doc) {
  const node = doc.querySelector('#intro-block div.p-t-5.p-b-5, #intro-block div, #intro-block');
  let text = textOf(node);
  text = text.replace(/^(敘述|叙述|简介|簡介)\s*[:：]?\s*/, '');
  if (!text) {
    const meta = doc.querySelector('meta[name="description"]');
    text = meta ? String(meta.getAttribute('content') || '').trim() : '';
  }
  return text;
}
function chapterLinkOf(doc, docToken) {
  const info = parsedToken(docToken);
  if (!info) return '';
  if (SERIES.has(info.classid)) {
    const read = doc.querySelector('a.reading, a[href^="/showinfo-16-"]');
    return read ? String(read.getAttribute('href') || '') : '';
  }
  return '';
}
async function getDoc(app, path) {
  let html;
  try {
    html = await app.http.text(BASE + path, {
      timeout: 20000,
      headers: {'User-Agent': UA, Referer: BASE + '/', Accept: 'text/html,application/xhtml+xml'},
    });
  } catch (error) {
    if (error && error.code === 'NOT_FOUND') throw Park.error('NOT_FOUND', '作品不存在或已下架');
    throw Park.error('NETWORK', '网络连接失败，请稍后重试');
  }
  if (!html || html.length < 80) throw Park.error('PARSE', '站点返回内容为空');
  return Park.html.parse(html);
}

Park.register({
  key: 'niacg',
  name: 'NiACG',
  version: '0.1.0',
  minAppVersion: '0.13.3',
  apiVersion: 2,
  type: 'comic',
  category: 'gallery',
  color: '#7E57C2',
  language: 'zh',
  homepage: BASE,
  description: 'NiACG（Xpicvid）：COS、CG、本子、套图与日韩漫画，按原站栏目浏览',
  domains: ['niacg.com', 'xpicvid.com', 'xunge.cyou'],
  linkPatterns: ['(?:niacg\\.com|xpicvid\\.com)/((?:moehome|showinfo|moeupup)-\\d+-\\d+(?:-0)?)\\.html'],
  idPattern: '^((?:moehome|showinfo|moeupup)-\\d+-\\d+(?:-0)?)$',
  idExample: 'moehome-1-162877',
  imageHeaders: {Referer: BASE + '/', 'User-Agent': UA},
  network: {
    mode: 'auto',
    vpnHint: true,
    headers: {'User-Agent': UA, Referer: BASE + '/', 'Accept-Language': 'zh-CN,zh;q=0.9'},
  },
  defaultFeed: 'latest',
  feeds: FEEDS.map(feed => ({key: feed.key, label: feed.label})),
  searchHint: '搜索作品名、标签；也可直接粘贴 moehome / showinfo / moeupup 链接',

  async feed(key, request = {}) {
    const feed = FEEDS.find(row => row.key === key) || FEEDS[0];
    const page = pageValue(request.page);
    const doc = await getDoc(this, pagePath(feed.classid, page));
    const items = cardsOf(doc);
    const hasNext = items.length > 0 && hasNextPage(doc, page);
    return {items, page, hasNext, ...(hasNext ? {cursor: String(page + 1)} : {})};
  },

  async search(request = {}) {
    const keyword = String(request.keyword || '').trim();
    const page = pageValue(request.page);
    if (!keyword) return {items: [], page: 1, hasNext: false};
    let path = '/e/search/?searchget=1&keyboard=' + encodeURIComponent(keyword) + '&show=title';
    if (page > 1) {
      const sid = this.store.get('niacg-search-' + keyword, '');
      if (!sid) return {items: [], page, hasNext: false};
      path = '/e/search/result/index.php?page=' + (page - 1) + '&searchid=' + encodeURIComponent(sid);
    }
    const doc = await getDoc(this, path);
    const sidMatch = /searchid=(\d+)/.exec(doc.documentElement ? doc.documentElement.outerHTML : '');
    if (sidMatch && page === 1) this.store.set('niacg-search-' + keyword, sidMatch[1]);
    const items = cardsOf(doc).filter(item => IMAGE_CLASSES.has(parsedToken(item.id).classid));
    const hasNext = items.length > 0 && hasNextPage(doc, page);
    return {items, page, hasNext};
  },

  async detail(id) {
    const info = parsedToken(id);
    if (!info) throw Park.error('NOT_FOUND', '作品不存在或已下架');
    let doc;
    try {
      doc = await getDoc(this, '/' + id + '.html');
    } catch (error) {
      if (error && error.code === 'NOT_FOUND') throw Park.error('NOT_FOUND', '作品不存在或已下架');
      throw error;
    }
    const h1 = doc.querySelector('h1.book-name, h1#book-name, h1');
    let title = textOf(h1);
    if (!title) {
      const t = doc.querySelector('title');
      title = textOf(t).replace(/\s+(日漫|韩漫|COS|CG|本子|套图|画廊|最新|漫画)\s*$/, '');
    }
    if (!title) throw Park.error('NOT_FOUND', '作品不存在或已下架');
    const tags = tagsOf(doc);
    const chapterHref = chapterLinkOf(doc, id);
    return {
      id,
      title,
      subtitle: CLASS_NAMES[info.classid] || '',
      cover: firstImage(doc),
      coverAspect: 0.71,
      mediaKind: 'comic',
      language: 'zh',
      description: introOf(doc),
      url: BASE + '/' + id + '.html',
      tags: tags.length ? [{namespace: 'tag', label: '标签', tags: tags.map(name => ({name, keyword: name}))}] : [],
      chapters: [{id: chapterHref || '_', title: chapterHref ? '开始阅读' : '阅读全部'}],
    };
  },

  async chapter(id, chapterId) {
    const info = parsedToken(id);
    if (!info) throw Park.error('NOT_FOUND', '作品不存在或已下架');
    let path;
    if (chapterId === '_' || !chapterId) {
      path = '/' + (info.kind === 'moeupup' ? info.token : 'moeupup-' + info.classid + '-' + info.item) + '.html';
    } else if (String(chapterId).startsWith('/')) {
      path = String(chapterId);
    } else {
      path = '/' + String(chapterId).replace(/^\/+/, '');
    }
    const doc = await getDoc(this, path);
    const images = [];
    const seen = new Set();
    const nodes = doc.querySelectorAll('img.comic_img, .comic_img');
    const candidates = nodes.length ? nodes : doc.querySelectorAll('img');
    for (const img of candidates) {
      let src = img.getAttribute('data-src') || img.getAttribute('src') || '';
      if (!src || /imgloading|\/skin\/|cat\.zhen\.si|chmsrv\.com|realsrv\.com|\/min\/slt\/|\/slthh\/|\/media\/categories\//i.test(src)) continue;
      if (!/xunge\.cyou/i.test(src)) continue;
      src = absImage(src);
      if (seen.has(src)) continue;
      seen.add(src);
      images.push({url: src, headers: {Referer: BASE + '/', 'User-Agent': UA}});
    }
    if (!images.length) throw Park.error('UNSUPPORTED', '该章节没有可读取的图片');
    return {pages: images};
  },
});
})();
