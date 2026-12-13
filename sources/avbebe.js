(function () {
'use strict';

// AVBEBE（WordPress / JNews）：分类页 /archives/category/{slug}/page/{n}、详情 /archives/{id}、
// 搜索 /?s={关键词}。播放器有 aiovg 直链、flowplayer（data-item 多集）、mp4 与 hgcloud iframe 四种。
const BASE = 'https://avbebe.org';
const MIRRORS = ['https://avbebe.org', 'https://avbebe.com'];
const MIRROR_KEY = 'avbebe:lastMirror';
let activeBase = BASE;
const RETRY_CODES = new Set(['NETWORK', 'TIMEOUT', 'CONNECT_TIMEOUT', 'RECEIVE_TIMEOUT', 'SEND_TIMEOUT', 'DNS', 'CONNECTION', 'RESPONSE_STREAM']);

function canSwitch(error) {
  if (!error) return false;
  if (RETRY_CODES.has(error.code)) return true;
  if (error.code === 'HTTP' && Number(error.status) >= 500) return true;
  return RETRY_CODES.has(error.reason) || RETRY_CODES.has(error.failureReason);
}

function mirrorOrder(app) {
  const selected = app && app.config ? String(app.config.mirror || '') : '';
  if (selected && selected !== 'auto') return MIRRORS.includes(selected) ? [selected] : [BASE];
  const saved = app && app.store && typeof app.store.get === 'function' ? String(app.store.get(MIRROR_KEY, '') || '') : '';
  const list = [];
  for (const host of [saved, BASE].concat(MIRRORS)) if (MIRRORS.includes(host) && !list.includes(host)) list.push(host);
  return list.length ? list : [BASE];
}
const UA = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Mobile Safari/537.36';
const TTL = 10 * 60 * 1000;
const LIMIT = 8;

// 分类 slug 来自站点导航（两份公开规则一致）。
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

const cache = new Map();

function absolute(href) {
  const text = String(href || '').trim();
  if (!text || text.startsWith('data:')) return '';
  if (text.startsWith('//')) return 'https:' + text.replace(/^(?:www\.)?avbebe\.com(?=\/|$)/i, 'avbebe.org');
  if (/^https:\/\//i.test(text)) return text.replace(/^https:\/\/(?:www\.)?avbebe\.com(?=\/|$)/i, 'https://avbebe.org');
  if (/^http:\/\//i.test(text)) return text.replace(/^http:/i, 'https:').replace(/^https:\/\/(?:www\.)?avbebe\.com(?=\/|$)/i, 'https://avbebe.org');
  if (text.startsWith('/')) return BASE + text;
  return BASE + '/' + text.replace(/^\.?\//, '');
}

function hostOf(value) {
  const m = /^https:\/\/([^/?#]+)/i.exec(String(value || ''));
  return m ? m[1] : '';
}

function extOf(value) {
  const text = String(value || '').split(/[?#]/)[0];
  const dot = text.lastIndexOf('.');
  return dot < 0 ? '' : text.slice(dot + 1).toLowerCase();
}

function workUrl(id) {
  return BASE + '/archives/' + encodeURIComponent(String(id));
}

function idOf(href) {
  const m = /\/archives\/([^/?#]+)/.exec(String(href || ''));
  return m ? decodeURIComponent(m[1]) : '';
}

function dateOf(text) {
  const m = /(\d{4})[年./-](\d{1,2})[月./-](\d{1,2})/.exec(String(text || ''));
  return m ? m[1] + '-' + String(m[2]).padStart(2, '0') + '-' + String(m[3]).padStart(2, '0') : '';
}

function categoryUrl(key, page) {
  const slug = CATEGORIES[key];
  const suffix = slug.split('/').map(encodeURIComponent).join('/');
  return BASE + '/archives/category/' + suffix + (page > 1 ? '/page/' + page : '');
}

function pickTitle(doc) {
  const own = doc.querySelector('h1.jeg_post_title, h1.entry-title, article h1');
  const text = Park.html.text(own);
  if (text) return text;
  const og = doc.querySelector('meta[property="og:title"]');
  const meta = og && og.getAttribute('content');
  if (meta) return String(meta).replace(/\s*[-–|│]\s*AVBEBE.*$/i, '').trim();
  const t = Park.html.text(doc.querySelector('title'));
  return t.replace(/\s*[-–|│].*$/, '').trim();
}

function pickCover(doc) {
  const og = doc.querySelector('meta[property="og:image"]');
  if (og && og.getAttribute('content')) return absolute(og.getAttribute('content'));
  const img = doc.querySelector('.jeg_featured img, .jeg_single_img img, article img');
  return img ? absolute(img.getAttribute('data-src') || img.getAttribute('src')) : '';
}

function pickTags(doc) {
  const out = [];
  for (const a of doc.querySelectorAll('.jeg_post_tags a, .jeg_meta_tags a')) {
    const name = Park.html.text(a);
    if (!name || out.some(tag => tag.name === name)) continue;
    out.push({name, keyword: name});
  }
  return out;
}

function pickCategory(doc) {
  return Park.html.text(doc.querySelector('h1 ~ .jeg_meta_category a, .jeg_post_category a, .jeg_meta_category a'));
}

function listItem(article) {
  const link = article.querySelector('h3.jeg_post_title a, h2.jeg_post_title a, h3 a, h2 a');
  if (!link) return null;
  const href = absolute(link.getAttribute('href'));
  const id = idOf(href);
  if (!id) return null;
  const img = article.querySelector('img');
  const cover = img ? absolute(img.getAttribute('data-src') || img.getAttribute('data-lazy-src') || img.getAttribute('src') || img.getAttribute('data-original')) : '';
  const date = dateOf(Park.html.text(article.querySelector('.jeg_meta_date')));
  const category = Park.html.text(article.querySelector('.jeg_post_category'));
  return {
    id,
    title: Park.html.text(link) || id,
    subtitle: [date, category].filter(Boolean).join(' · '),
    cover: cover || '',
    coverAspect: 16 / 9,
    mediaKind: 'video',
    url: workUrl(id),
    uploaded: date,
  };
}

function parseList(doc, page) {
  const seen = new Set();
  const items = [];
  for (const article of doc.querySelectorAll('article.jeg_post, article')) {
    const item = listItem(article);
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    items.push(item);
  }
  let maxPage = page;
  for (const a of doc.querySelectorAll('.jeg_pagenav a, .page-numbers a, nav a')) {
    const m = /\/page\/(\d+)/.exec(a.getAttribute('href') || '');
    if (m) maxPage = Math.max(maxPage, Number(m[1]) || 0);
  }
  const text = Park.html.text(doc.body);
  const counter = /Page\s+(\d+)\s+of\s+(\d+)/i.exec(text);
  const hasNext = counter ? page < Number(counter[2]) : maxPage > page;
  return {
    items,
    page,
    ...(maxPage > page ? {totalPages: maxPage} : {}),
    hasNext,
    ...(hasNext ? {cursor: String(page + 1)} : {}),
  };
}

/** 从详情页 HTML 解析剧集：flowplayer 多集、aiovg 直链、mp4、iframe 网页播放。 */
function parseEpisodes(doc) {
  const episodes = [];
  const add = (episode) => {
    if (!episode || !episode.sources.length && !episode.page) return;
    const exists = episodes.find(row => row.title === episode.title && row.page === episode.page &&
      row.sources.length === episode.sources.length &&
      row.sources.every((src, i) => src.url === episode.sources[i].url));
    if (!exists) episodes.push(episode);
  };
  const sourceOf = (url, label) => {
    const target = absolute(url);
    if (!/^https:\/\//i.test(target)) return null;
    const format = /\.m3u8(?:[?#]|$)/i.test(target) ? 'hls' : (extOf(target) || 'mp4');
    const quality = Number((/(\d{3,4})\s*[pP]?/.exec(label || '') || [])[1]) || 0;
    return {url: target, format, ...(quality ? {quality, label: quality + 'P'} : {})};
  };
  const sourceRank = source => /(^|\.)52cute\.com$/i.test(hostOf(source.url)) ? 2 : (/(^|\.)cdn2020\.com$/i.test(hostOf(source.url)) ? 0 : 1);

  // 1. flowplayer：每个 data-item 是一集，sources 里可能有多个清晰度。
  const items = doc.querySelectorAll('[data-item]');
  let index = 0;
  for (const el of items) {
    const raw = el.getAttribute('data-item');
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
    const sources = data.sources.map(src => sourceOf(src && src.src, src && (src.label || src.resolution || src.size))).filter(Boolean);
    if (!sources.length) continue;
    sources.sort((a, b) => sourceRank(b) - sourceRank(a));
    index += 1;
    add({title: String(data.title || data.name || ('第' + String(index).padStart(2, '0') + '集')), sources});
  }

  // 2. aiovg / 原生 video：source 列表（多清晰度合成一集）。
  const sources = [];
  for (const el of doc.querySelectorAll('video[src], source[src]')) {
    const src = sourceOf(el.getAttribute('src'), el.getAttribute('size') || el.getAttribute('label') || el.getAttribute('res') || '');
    if (src && !sources.some(row => row.url === src.url)) sources.push(src);
  }
  if (sources.length) { sources.sort((a, b) => sourceRank(b) - sourceRank(a)); add({title: episodes.length ? '其他线路' : '正片', sources}); }

  // 3. iframe：只有确实没解析出直链时才用，交给应用内网页播放。
  if (!episodes.length) {
    for (const el of doc.querySelectorAll('iframe[src], iframe[data-src]')) {
      const url = absolute(el.getAttribute('src') || el.getAttribute('data-src'));
      if (!/^https:\/\//i.test(url)) continue;
      const player = /hgcloud|\/e\/|player|embed|m3u8/i.test(url);
      if (!player) continue;
      add({title: '网页播放', sources: [], page: url});
      break;
    }
  }
  return episodes;
}

function toChapters(episodes) {
  return episodes.map((episode, i) => ({
    id: String(i),
    title: episode.title || ('第' + String(i + 1).padStart(2, '0') + '集'),
  }));
}

Park.register({
  key: 'avbebe',
  name: 'AVBEBE',
  version: '0.1.3',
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
  imageHeaders: {Referer: BASE + '/', 'User-Agent': UA},
  network: {
    mode: 'auto',
    vpnHint: true,
    headers: {'User-Agent': UA, 'Referer': BASE + '/', 'Accept-Language': 'zh-CN,zh;q=0.9'},
  },
  media: {mode: 'native', scope: 'session', origin: BASE},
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

  async doc(path, params) {
    let lastError = null;
    for (const host of mirrorOrder(this)) {
      try {
        const html = await this.http.text(host + path, {
          params,
          timeout: 25000,
          headers: {Referer: host + '/'},
        });
        if (!html || !/<\/html>|<article|<body/i.test(html)) throw Park.error('PARSE', '站点返回无效数据');
        activeBase = host;
        if (this.store && typeof this.store.set === 'function') this.store.set(MIRROR_KEY, host);
        return {html, doc: Park.html.parse(html), host};
      } catch (error) {
        lastError = error;
        if (!canSwitch(error)) throw error;
      }
    }
    if (lastError && lastError.code) throw lastError;
    throw Park.error('NETWORK', '网络连接失败，请稍后重试');
  },

  async feed(key, request = {}) {
    if (!Object.prototype.hasOwnProperty.call(CATEGORIES, key)) throw Park.error('CONFIG', '未知列表');
    const page = Math.max(1, Math.floor(Number(request.page) || 1));
    const {doc} = await this.doc(categoryUrl(key, page).slice(BASE.length));
    return parseList(doc, page);
  },

  async search(request = {}) {
    const keyword = String(request.keyword || '').trim();
    const page = Math.max(1, Math.floor(Number(request.page) || 1));
    if (!keyword) return {items: [], page: 1, hasNext: false};
    const {doc} = await this.doc('/', page > 1 ? {s: keyword, paged: page} : {s: keyword});
    return parseList(doc, page);
  },

  async detail(id) {
    const {doc, html} = await this.doc('/archives/' + encodeURIComponent(String(id)));
    const title = pickTitle(doc);
    if (!title) throw Park.error('NOT_FOUND', '作品不存在或已被删除');
    const episodes = parseEpisodes(doc);
    cache.set(String(id), {time: Date.now(), episodes});
    while (cache.size > LIMIT) cache.delete(cache.keys().next().value);
    const cover = pickCover(doc);
    const tags = pickTags(doc);
    const category = pickCategory(doc);
    const summary = doc.querySelector('meta[name="description"]');
    const description = Park.html.text(doc.querySelector('.jeg_post_subtitle, .jeg_post_excerpt')) ||
      (summary && summary.getAttribute('content')) || '';
    const date = dateOf(Park.html.text(doc.querySelector('.jeg_meta_date')));
    return {
      id: String(id),
      title,
      subtitle: [category, date].filter(Boolean).join(' · '),
      cover,
      coverAspect: 16 / 9,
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
    if (!episode) throw Park.error('UNSUPPORTED', '需要在网页中播放');
    if (episode.page) throw Park.error('UNSUPPORTED', '需要在网页中播放');
    const list = episode.sources.map(src => ({
      ...(src.quality ? {quality: src.quality, label: src.label} : {label: '原画'}),
      url: src.url,
      format: src.format === 'hls' ? 'hls' : src.format,
      headers: {Referer: activeBase || BASE},
    }));
    if (!list.length) throw Park.error('UNSUPPORTED', '需要在网页中播放');
    list.sort((a, b) => (b.quality || 0) - (a.quality || 0));
    list[0].preferred = true;
    return list;
  },

  async webVideo(id, episodeId) {
    const episodes = await this.episodesOf(id).catch(() => []);
    const index = Number(episodeId);
    const episode = Number.isInteger(index) && index >= 0 && index < episodes.length ? episodes[index] : episodes[0];
    const url = episode && episode.page ? episode.page : workUrl(id);
    const host = hostOf(url) || 'avbebe.org';
    return {
      url,
      navigationDomains: host === 'avbebe.org' ? ['avbebe.org', 'avbebe.com'] : [host, 'avbebe.org', 'avbebe.com'],
      frameDomains: host === 'avbebe.org' ? ['avbebe.org', 'avbebe.com'] : [host, 'avbebe.org', 'avbebe.com'],
    };
  },

  async episodesOf(id) {
    const key = String(id);
    const hit = cache.get(key);
    if (hit && Date.now() - hit.time < TTL) return hit.episodes;
    const {doc} = await this.doc('/archives/' + encodeURIComponent(key));
    const episodes = parseEpisodes(doc);
    cache.set(key, {time: Date.now(), episodes});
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
    'en': {
      '中文 AV 视频站，支持分类、搜索与直链/网页播放': 'Chinese AV site with categories, search and direct/web playback',
      '新番': 'New', '動畫卡通': 'Animation', '3D動畫': '3D', '泡麵番': 'Short',
      '高清中字': 'Subbed HD', '無碼破解': 'Uncensored', '高清素人': 'Amateur HD', '綜合AV': 'AV',
      '華語素人': 'Chinese amateur', '華語片商': 'Chinese studio', '网页播放': 'Web player',
      '作品不存在或已被删除': 'This work does not exist or has been removed',
      '站点返回无效数据': 'The site returned invalid data',
    },
    'ja': {
      '中文 AV 视频站，支持分类、搜索与直链/网页播放': '中国語 AV サイト。カテゴリ・検索・直接/Web 再生に対応',
      '新番': '新着', '動畫卡通': 'アニメ', '3D動畫': '3D', '泡麵番': 'ショート',
      '高清中字': '字幕付きHD', '無碼破解': '無修正', '高清素人': '素人HD', '綜合AV': 'AV',
      '華語素人': '中国語素人', '華語片商': '中国語メーカー', '网页播放': 'Web 再生',
      '作品不存在或已被删除': '作品が存在しないか削除されました',
      '站点返回无效数据': 'サイトが無効なデータを返しました',
    },
    'ko': {
      '中文 AV 视频站，支持分类、搜索与直链/网页播放': '중국어 AV 사이트. 카테고리, 검색, 직접/웹 재생 지원',
      '新番': '신작', '動畫卡通': '애니메이션', '3D動畫': '3D', '泡麵番': '단편',
      '高清中字': '자막 HD', '無碼破解': '무수정', '高清素人': '아마추어 HD', '綜合AV': 'AV',
      '華語素人': '중국어 아마추어', '華語片商': '중국어 제작사', '网页播放': '웹 재생',
      '作品不存在或已被删除': '작품이 없거나 삭제되었습니다',
      '站点返回无效数据': '사이트가 잘못된 데이터를 반환했습니다',
    },
  },
});
})();
