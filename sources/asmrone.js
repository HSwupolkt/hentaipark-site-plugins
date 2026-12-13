(function () {
'use strict';

// ASMR.ONE（kikoeru 风格公开接口）：列表 /works、搜索 /search/{关键词}、详情 /workInfo/{番号}、
// 目录树 /tracks/{番号}、封面 /cover/{id}.jpg、媒体 /media/stream/{作品}/{文件}。
const WEB = 'https://www.asmr.one';
const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36';
const PAGE_SIZE = 20;
const NODE_PAGE = 1000;
const TREE_TTL = 10 * 60 * 1000;
const TREE_LIMIT = 8;

const AUDIO_EXT = ['mp3', 'wav', 'flac', 'm4a', 'aac', 'ogg', 'opus', 'wma'];
const VIDEO_EXT = ['mp4', 'm4v', 'mkv', 'webm', 'm3u8'];
const SUBTITLE_EXT = ['vtt', 'lrc', 'srt'];
const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif'];
const SCRIPT_EXT = ['txt', 'md'];

// 目录树按作品缓存，避免每次进目录都重新抓一遍。
const trees = new Map();

function apiOf(self) {
  const host = String((self.config && self.config.apiHost) || 'api.asmr.one');
  return 'https://' + host + '/api';
}

function requestError(error) {
  if (!error) return error;
  if (error.code === 'CONFIRM_REQUIRED') {
    return Park.error('CLOUDFLARE', '站点验证暂未完成', {url: WEB + '/'});
  }
  if (error.code === 'HTTP') {
    const status = Number(error.status);
    if (status === 403 || status === 429) {
      return Park.error('CLOUDFLARE', '站点验证暂未完成', {url: WEB + '/'});
    }
    if (status === 404 || status === 410) return Park.error('NOT_FOUND', '作品不存在或已下架');
    if (status >= 500) return Park.error('NETWORK', '站点接口暂时不可用，请稍后重试');
  }
  return error;
}

async function requestJson(self, url, opts) {
  try {
    return await self.http.json(url, opts);
  } catch (error) {
    if (error && error.code === 'PARSE') error = Park.error('CLOUDFLARE', '站点验证暂未完成', {url: WEB + '/'});
    throw requestError(error);
  }
}

async function requestPost(self, url, opts) {
  try {
    return await self.http.post(url, opts);
  } catch (error) {
    if (error && error.code === 'PARSE') error = Park.error('CLOUDFLARE', '站点验证暂未完成', {url: WEB + '/'});
    throw requestError(error);
  }
}

function extOf(value) {
  const text = String(value || '').split(/[?#]/)[0];
  const dot = text.lastIndexOf('.');
  return dot < 0 ? '' : text.slice(dot + 1).toLowerCase();
}

// 统一成 RJ01683351 这种形态：6 位保持，7 位补到 8 位，6 位以下补到 6 位。
function canon(value) {
  let text = String(value == null ? '' : value).trim();
  if (!text) return '';
  const link = /asmr\.one\/work\/([A-Za-z]{2}[\s_-]?\d{2,8})/i.exec(text);
  if (link) text = link[1];
  const named = /^([A-Za-z]{2})[\s_-]*(\d{2,8})$/.exec(text);
  let prefix = 'RJ';
  let digits = '';
  if (named) {
    prefix = named[1].toUpperCase();
    if (prefix !== 'RJ' && prefix !== 'VJ' && prefix !== 'BJ') return '';
    digits = named[2];
  } else if (/^\d{2,8}$/.test(text)) {
    digits = text;
  } else {
    return '';
  }
  digits = digits.replace(/^0+/, '') || '0';
  if (digits.length < 6) digits = digits.padStart(6, '0');
  else if (digits.length === 7) digits = digits.padStart(8, '0');
  if (digits.length > 8) return '';
  return prefix + digits;
}

function clock(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const hour = Math.floor(total / 3600);
  const minute = Math.floor((total % 3600) / 60);
  const second = total % 60;
  const pad = value => String(value).padStart(2, '0');
  return (hour ? hour + ':' + pad(minute) : String(minute)) + ':' + pad(second);
}

// 原站标签名就是展示名（多数已本地化），为空时才退回 i18n；检索沿用同一个名字。
function tagEntries(work) {
  const rows = Array.isArray(work && work.tags) ? work.tags : [];
  const out = [];
  for (const tag of rows) {
    if (!tag || typeof tag !== 'object') continue;
    const raw = String(tag.name || '').trim();
    const i18n = tag.i18n && typeof tag.i18n === 'object' ? tag.i18n : {};
    const zh = i18n['zh-cn'] && i18n['zh-cn'].name;
    const en = i18n['en-us'] && i18n['en-us'].name;
    const ja = i18n['ja-jp'] && i18n['ja-jp'].name;
    const label = String(raw || zh || en || ja || '').trim();
    if (!label) continue;
    if (out.some(item => item.label === label)) continue;
    out.push({label, key: label});
  }
  return out;
}

function imageUrl(value, base) {
  const raw = String(value || '').trim().replace(/^`+|`+$/g, '').replace(/&amp;/g, '&');
  if (!raw || /^(?:data:|javascript:|blob:|about:)/i.test(raw)) return '';
  if (/(?:^|\/)(?:blank|spacer|placeholder|loading|load)\.(?:gif|png|svg)(?:$|[?#])/i.test(raw)) return '';
  let url;
  try { url = new URL(raw, String(base || WEB) + '/'); } catch (_) { return ''; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return '';
  if (/^(?:localhost|127\.|0\.0\.0\.0|\[::1\])$/i.test(url.hostname)) return '';
  return url.href;
}

function coverOf(work, base) {
  const value = work && (work.mainCoverUrl || work.thumbnailCoverUrl || work.samCoverUrl || work.coverUrl || work.cover);
  const direct = imageUrl(value, base);
  if (direct) return direct;
  if (work && work.id) return imageUrl(base + '/cover/' + encodeURIComponent(String(work.id)) + '.jpg?type=main', base);
  return '';
}

// 语言状态与媒体形态用于 App 音声库筛选，必须按原站明确信息落入具体值；
// 不能留空，否则“中文配音 / 中文字幕 / 外语原版 / 纯音频 / 带视频”等筛选项会全部命中 0 条。
function flag(value) {
  return value === true || value === 1 || value === '1' || value === 'true';
}

function languageOf(work) {
  const tags = Array.isArray(work && work.tags) ? work.tags : [];
  const blob = [
    work && work.title,
    work && work.name,
    work && work.description,
    work && work.intro,
    ...tags.map(tag => tag && (tag.name || (tag.i18n && tag.i18n['zh-cn'] && tag.i18n['zh-cn'].name))),
  ].filter(Boolean).join(' ');
  if (/(中文配音|汉语配音|中文语音|国语配音|中配版|中配)/.test(blob)) return 'chineseSpoken';
  if (/^(zh|cn|chs|chinese)$/i.test(String((work && (work.language || work.lang)) || ''))) return 'chineseSpoken';
  if (flag(work && (work.has_subtitle || work.hasSubtitle || work.subtitle || work.subtitled))) return 'chineseSubtitled';
  return 'foreignOriginal';
}

function mediaFormOf(work) {
  const type = String((work && (work.type || work.work_type || work.media_type || work.mediaType)) || '').toLowerCase();
  const hasVideo = flag(work && work.has_video) || flag(work && work.hasVideo) || flag(work && work.is_video) || flag(work && work.isVideo) || flag(work && work.video) || flag(work && work.movie);
  const hasAudio = flag(work && work.has_audio) || flag(work && work.hasAudio);
  const tags = Array.isArray(work && work.tags) ? work.tags : [];
  const blob = [work && work.title, ...tags.map(tag => tag && tag.name)].filter(Boolean).join(' ');
  if (hasVideo || /video/.test(type) || /视频版|带视频|视频作品|音画|動画|动画影片/.test(blob)) {
    if (hasAudio || /音画|音频.*视频|视频.*音频/.test(blob)) return 'mixed';
    return 'videoOnly';
  }
  return 'audioOnly';
}

function workItem(work, base) {
  if (!work || typeof work !== 'object') throw Park.error('PARSE', '站点返回无效数据');
  // 作品身份只用番号：缺番号的作品无法拼详情链接，按无效条目跳过。
  const id = canon(work.source_id);
  if (!id) throw Park.error('PARSE', '站点返回无效数据');
  const rate = Number(work.rate_average_2dp);
  const duration = Number(work.duration);
  const entries = tagEntries(work);
  const authors = (Array.isArray(work.vas) ? work.vas : [])
    .map(va => String((va && va.name) || '').trim()).filter(Boolean);
  return {
    id,
    title: String(work.title || id),
    subtitle: String(work.name || (work.circle && work.circle.name) || ''),
    cover: coverOf(work, base),
    mediaKind: 'voice',
    voiceLanguageStatus: languageOf(work),
    voiceMediaForm: mediaFormOf(work),
    authors,
    uploaded: String(work.release || work.create_date || ''),
    ...(Number.isFinite(rate) && rate > 0 ? {rating: Math.round(rate * 100) / 100} : {}),
    ...(Number.isFinite(duration) && duration > 0 ? {duration} : {}),
    ...(flag(work.has_subtitle || work.hasSubtitle || work.subtitle || work.subtitled) ? {badge: '字幕', badgeColor: '#2E7D32'} : {}),
    tags: entries.length
      ? [{namespace: 'tag', label: '标签', tags: entries.map(tag => ({name: tag.label, keyword: '$tag:' + tag.key + '$'}))}]
      : [],
  };
}

function pageOf(data, page, base) {
  if (!data || typeof data !== 'object' || data.error) throw Park.error('PARSE', '站点返回无效数据');
  if (!Array.isArray(data.works)) throw Park.error('PARSE', '站点返回无效数据');
  const pagination = data.pagination && typeof data.pagination === 'object' ? data.pagination : {};
  const pick = (...keys) => {
    for (const key of keys) {
      if (pagination[key] !== undefined && pagination[key] !== null) return pagination[key];
    }
    return undefined;
  };
  const total = Number(pick('totalCount', 'total_count', 'total'));
  const size = Number(pick('pageSize', 'page_size')) || PAGE_SIZE;
  const current = Number(pick('currentPage', 'current_page', 'page')) || page;
  const items = [];
  for (const work of data.works) {
    try {
      items.push(workItem(work, base));
    } catch (_) {
      // 个别作品缺番号时跳过，全部解析失败再按解析错误上报。
    }
  }
  if (!items.length && data.works.length) throw Park.error('PARSE', '站点返回无效数据');
  const hasNext = Number.isFinite(total) ? current * size < total : data.works.length >= size;
  return {
    items,
    page: current,
    ...(Number.isFinite(total) && total >= 0
      ? {total, totalPages: Math.max(1, Math.ceil(total / size))}
      : {}),
    hasNext,
    ...(hasNext ? {cursor: String(current + 1)} : {}),
  };
}

function kindOf(node) {
  const type = String(node.type || '').toLowerCase();
  const ext = extOf(node.title);
  if (Array.isArray(node.children) || type === 'folder' || type === 'directory') return 'directory';
  if (type === 'audio' || AUDIO_EXT.includes(ext)) return 'audio';
  if (type === 'text') return SUBTITLE_EXT.includes(ext) ? 'subtitle' : 'script';
  if (SUBTITLE_EXT.includes(ext)) return 'subtitle';
  if (type === 'image' || IMAGE_EXT.includes(ext)) return 'image';
  if (type === 'pdf' || ext === 'pdf') return 'other';
  if (type === 'video' || VIDEO_EXT.includes(ext)) return 'video';
  if (SCRIPT_EXT.includes(ext)) return 'script';
  return 'other';
}

function mediaUrl(node) {
  const url = String(node.mediaStreamUrl || node.mediaDownloadUrl || node.streamLowQualityUrl || '');
  return /^https:\/\//i.test(url) ? url : '';
}

function buildNodes(entries, parentPath) {
  const out = [];
  for (const entry of Array.isArray(entries) ? entries : []) {
    if (!entry || typeof entry !== 'object') continue;
    const name = String(entry.title || '').trim();
    if (!name) continue;
    const path = parentPath.concat(name);
    const kind = kindOf(entry);
    const node = {name, path, kind, url: mediaUrl(entry), size: Number(entry.size) || 0, children: []};
    if (kind === 'directory') node.children = buildNodes(entry.children, path);
    out.push(node);
  }
  return out;
}

async function fetchTracks(self, base, id) {
  const data = await requestJson(self, base + '/tracks/' + encodeURIComponent(id), {params: {v: 1}, timeout: 30000});
  if (!Array.isArray(data)) throw Park.error('PARSE', '音轨数据无效');
  return buildNodes(data, []);
}

async function loadTree(self, workId) {
  const source = canon(workId);
  if (!source) throw Park.error('NOT_FOUND', '作品编号无效');
  const base = apiOf(self);
  const key = base + '|' + source;
  const now = Date.now();
  const hit = trees.get(key);
  if (hit && now - hit.time < TREE_TTL) return hit.nodes;
  const remember = nodes => {
    trees.delete(key);
    trees.set(key, {time: now, nodes});
    while (trees.size > TREE_LIMIT) trees.delete(trees.keys().next().value);
    return nodes;
  };
  let last = null;
  try {
    return remember(await fetchTracks(self, base, source.slice(2)));
  } catch (err) {
    last = err;
  }
  // 少数 VJ/BJ 作品的数字 ID 与番号数字不同，退回详情拿真实 ID 再试一次。
  const work = await resolveWork(self, source).catch(() => null);
  const numeric = work && work.id ? String(work.id) : '';
  if (numeric && numeric !== source.slice(2)) {
    try {
      return remember(await fetchTracks(self, base, numeric));
    } catch (err) {
      last = err;
    }
  }
  throw last || Park.error('PARSE', '音轨数据无效');
}

async function resolveWork(self, value) {
  const source = canon(value);
  if (!source) throw Park.error('NOT_FOUND', '作品编号无效');
  const base = apiOf(self);
  try {
    const data = await requestJson(self, base + '/workInfo/' + encodeURIComponent(source.slice(2)), {timeout: 20000});
    if (data && typeof data === 'object' && !data.error && (data.title || data.id)) return data;
  } catch (err) {
    if (!err || (err.code !== 'NOT_FOUND' && err.code !== 'HTTP')) throw err;
  }
  const found = await requestJson(self, base + '/search/' + encodeURIComponent(source), {
    params: {page: 1, pageSize: PAGE_SIZE, order: 'create_date', sort: 'desc', subtitle: 0, includeTranslationWorks: 'true'},
    timeout: 20000,
  });
  const works = found && Array.isArray(found.works) ? found.works : [];
  const hit = works.find(work => canon(work && work.source_id) === source) || works[0];
  if (!hit) throw Park.error('NOT_FOUND', '作品编号无效');
  return hit;
}

function segmentsOf(id) {
  const text = String(id == null ? '' : id);
  const body = /^[df]:/.test(text) ? text.slice(2) : text;
  if (!body) return [];
  return body.split('/').map(part => {
    try { return decodeURIComponent(part); } catch (_) { return part; }
  });
}

function findNode(nodes, segments) {
  let list = nodes;
  for (let i = 0; i < segments.length; i++) {
    const node = list.find(item => item.name === segments[i]);
    if (!node) return null;
    if (i === segments.length - 1) return node;
    if (node.kind !== 'directory') return null;
    list = node.children;
  }
  return null;
}

function nodeId(node) {
  return (node.kind === 'directory' ? 'd:' : 'f:') + node.path.map(encodeURIComponent).join('/');
}

function voiceNode(node) {
  return {id: nodeId(node), name: node.name, type: node.kind};
}

function firstAudio(nodes) {
  for (const node of nodes) {
    if (node.kind === 'audio') return node;
    if (node.kind === 'directory') {
      const hit = firstAudio(node.children);
      if (hit) return hit;
    }
  }
  return null;
}

const subtitleOption = {
  key: 'subtitle', label: '只看有字幕', type: 'switch', default: false,
};
const orderOption = {
  key: 'order', label: '排序', type: 'select', default: 'dl_count',
  values: [
    {value: 'dl_count', label: '下载量'},
    {value: 'create_date', label: '最新收录'},
    {value: 'release', label: '发售日期'},
    {value: 'rate_average_2dp', label: '评分'},
  ],
};

Park.register({
  key: 'asmrone',
  name: 'ASMR.ONE',
  version: '0.0.11',
  minAppVersion: '0.13.3',
  apiVersion: 2,
  type: 'voice',
  category: 'asmr',
  color: '#E23A5E',
  homepage: WEB,
  description: '日本同人音声资料库，支持推荐、搜索、标签筛选、语言/媒体形态筛选与目录播放',
  domains: ['asmr.one', 'asmr-100.com', 'asmr-200.com', 'asmr-300.com'],
  linkPatterns: ['asmr\\.one/work/((?:[Rr][Jj]|[Vv][Jj]|[Bb][Jj])\\d{2,8})'],
  idPattern: '^((?:[Rr][Jj]|[Vv][Jj]|[Bb][Jj])[\\s_-]*\\d{2,8})$',
  idExample: 'RJ01683351',
  imageHeaders: {Referer: WEB + '/', 'User-Agent': UA},
  network: {
    mode: 'auto',
    vpnHint: true,
    headers: {'User-Agent': UA, 'Referer': WEB + '/', 'Accept': 'application/json'},
  },
  media: {mode: 'native', scope: 'session', origin: 'https://api.asmr.one', referrerDomains: ['asmr.one', 'asmr-100.com', 'asmr-200.com', 'asmr-300.com']},
  settings: [{
    key: 'apiHost', label: 'API 域名', type: 'select', default: 'api.asmr.one',
    values: [
      {value: 'api.asmr.one', label: 'api.asmr.one'},
      {value: 'api.asmr-200.com', label: 'api.asmr-200.com'},
      {value: 'api.asmr-100.com', label: 'api.asmr-100.com'},
      {value: 'api.asmr-300.com', label: 'api.asmr-300.com'},
    ],
  }],
  defaultFeed: 'popular',
  feeds: [
    {key: 'popular', label: '推荐', options: [subtitleOption]},
    {key: 'latest', label: '最新', options: [subtitleOption]},
    {key: 'release', label: '发售', options: [subtitleOption]},
    {key: 'rating', label: '评分', options: [subtitleOption]},
    {key: 'downloads', label: '下载量', options: [subtitleOption]},
  ],
  searchFilters: [orderOption, subtitleOption],
  searchHint: '支持标签语法：$tag:标签$、$va:声优$、$circle:社团$；也可直接粘贴 RJ 号或作品链接',

  async feed(key, request = {}) {
    const base = apiOf(this);
    const page = Math.max(1, Math.floor(Number(request.page) || 1));
    const subtitle = request.options && request.options.subtitle ? 1 : 0;
    if (key === 'popular') {
      const res = await requestPost(this, base + '/recommender/popular', {
        json: {keyword: ' ', page, pageSize: PAGE_SIZE, subtitle, localSubtitledWorks: [], withPlaylistStatus: []},
        readOnly: true,
        timeout: 25000,
      });
      return pageOf(res.json(), page, base);
    }
    const orders = {latest: 'create_date', release: 'release', rating: 'rate_average_2dp', downloads: 'dl_count'};
    const order = orders[key];
    if (!order) throw Park.error('CONFIG', '未知列表');
    const data = await requestJson(this, base + '/works', {
      params: {page, pageSize: PAGE_SIZE, subtitle, order, sort: 'desc'},
      timeout: 25000,
    });
    return pageOf(data, page, base);
  },

  async search(request = {}) {
    const keyword = String(request.keyword || '').trim();
    const page = Math.max(1, Math.floor(Number(request.page) || 1));
    if (!keyword) return {items: [], page: 1, hasNext: false};
    const filters = request.filters || {};
    const order = ['dl_count', 'create_date', 'release', 'rate_average_2dp'].includes(filters.order)
      ? filters.order : 'dl_count';
    const code = canon(keyword);
    const path = code || keyword;
    const base = apiOf(this);
    const data = await requestJson(this, base + '/search/' + encodeURIComponent(path), {
      params: {
        page, pageSize: PAGE_SIZE, order, sort: 'desc',
        subtitle: filters.subtitle ? 1 : 0, includeTranslationWorks: 'true',
      },
      timeout: 25000,
    });
    return pageOf(data, page, base);
  },

  async detail(id) {
    const work = await resolveWork(this, id);
    const item = workItem(work, apiOf(this));
    const vas = (Array.isArray(work.vas) ? work.vas : [])
      .map(va => String((va && va.name) || '').trim()).filter(Boolean);
    const circle = String(work.name || '').trim();
    const entries = tagEntries(work);
    const tags = [];
    if (vas.length) tags.push({namespace: 'va', label: '声优', tags: vas.map(name => ({name, keyword: '$va:' + name + '$'}))});
    if (circle) tags.push({namespace: 'circle', label: '社团', tags: [{name: circle, keyword: '$circle:' + circle + '$'}]});
    if (entries.length) tags.push({namespace: 'tag', label: '标签', tags: entries.map(tag => ({name: tag.label, keyword: '$tag:' + tag.key + '$'}))});
    const lines = [];
    if (circle) lines.push('社团：' + circle);
    if (work.release) lines.push('发售：' + work.release);
    if (Number(work.duration) > 0) lines.push('时长：' + clock(work.duration));
    if (vas.length) lines.push('声优：' + vas.join('、'));
    if (work.has_subtitle === true) lines.push('字幕：有');
    if (Number(work.price) > 0) lines.push('售价：' + Number(work.price) + ' JPY');
    const description = String(work.description || work.intro || '').trim();
    return {
      ...item,
      url: WEB + '/work/' + item.id,
      authors: vas,
      description: description || lines.join('\n'),
      tags,
      voiceRoot: {id: 'd:', name: item.title, type: 'directory'},
    };
  },

  async voiceDirectory(workId, directoryId, options = {}) {
    const nodes = await loadTree(this, workId);
    const segments = segmentsOf(directoryId);
    const node = segments.length ? findNode(nodes, segments) : {kind: 'directory', children: nodes};
    if (!node || node.kind !== 'directory') throw Park.error('NOT_FOUND', '目录不存在');
    const page = Math.max(1, Math.floor(Number(options.page) || 1));
    const start = (page - 1) * NODE_PAGE;
    return {
      items: node.children.slice(start, start + NODE_PAGE).map(voiceNode),
      hasNext: start + NODE_PAGE < node.children.length,
    };
  },

  async voiceResource(workId, nodeIdValue) {
    const nodes = await loadTree(this, workId);
    const node = findNode(nodes, segmentsOf(nodeIdValue));
    if (!node || node.kind === 'directory') throw Park.error('NOT_FOUND', '目录不存在');
    if (!node.url) throw Park.error('PARSE', '媒体数据无效');
    return {url: node.url, format: extOf(node.name) || extOf(node.url)};
  },

  async videos(workId, episodeId) {
    const nodes = await loadTree(this, workId);
    const id = String(episodeId == null ? '' : episodeId);
    const node = !id || id === '_' ? firstAudio(nodes) : findNode(nodes, segmentsOf(id));
    if (!node || node.kind !== 'audio' || !node.url) throw Park.error('UNSUPPORTED', '此节点无法播放');
    const format = extOf(node.name) || extOf(node.url);
    if (!AUDIO_EXT.includes(format)) throw Park.error('UNSUPPORTED', '此节点无法播放');
    return [{label: '原画', url: node.url, format, preferred: true}];
  },

  async random() {
    const base = apiOf(this);
    const head = await requestJson(this, base + '/works', {
      params: {page: 1, pageSize: 1, subtitle: 0, order: 'create_date', sort: 'desc'},
      timeout: 20000,
    });
    const total = Number(head && head.pagination && head.pagination.totalCount);
    if (!Number.isFinite(total) || total < 1) throw Park.error('PARSE', '站点返回无效数据');
    const pages = Math.min(Math.ceil(total / PAGE_SIZE), 1000);
    const page = 1 + Math.floor(Math.random() * pages);
    const data = await requestJson(this, base + '/works', {
      params: {page, pageSize: PAGE_SIZE, subtitle: 0, order: 'create_date', sort: 'desc'},
      timeout: 20000,
    });
    const works = data && Array.isArray(data.works) ? data.works : [];
    if (!works.length) throw Park.error('NOT_FOUND', '作品编号无效');
    const work = works[Math.floor(Math.random() * works.length)];
    return canon(work.source_id) || canon(String(work.id || ''));
  },

  i18n: {
    'zh-Hant': {
      '日本同人音声资料库，支持推荐、搜索、标签筛选与目录播放': '日本同人音聲資料庫，支援推薦、搜尋、標籤篩選與目錄播放',
      '发售': '發售', '下载量': '下載量', '只看有字幕': '只看有字幕',
      '社团': '社團', '声优': '聲優', '时长': '時長', '售价': '售價',
      '作品编号无效': '作品編號無效', '站点返回无效数据': '網站傳回無效資料',
      '目录不存在': '目錄不存在', '此节点无法播放': '此節點無法播放', '音轨数据无效': '音軌資料無效',
    },
    'en': {
      '日本同人音声资料库，支持推荐、搜索、标签筛选与目录播放': 'Japanese doujin voice archive with recommendations, search, tags and folder playback',
      '推荐': 'Recommended', '发售': 'Release', '下载量': 'Downloads', '只看有字幕': 'Subtitled only',
      '社团': 'Circle', '声优': 'Voice actor', '时长': 'Duration', '售价': 'Price',
      '作品编号无效': 'Invalid work code', '站点返回无效数据': 'The site returned invalid data',
      '目录不存在': 'Folder not found', '此节点无法播放': 'This item cannot be played',
      '音轨数据无效': 'Invalid track data',
    },
    'ja': {
      '日本同人音声资料库，支持推荐、搜索、标签筛选与目录播放': '同人音声のアーカイブ。おすすめ・検索・タグ・フォルダ再生に対応',
      '推荐': 'おすすめ', '发售': '発売日', '下载量': 'ダウンロード数', '只看有字幕': '字幕ありのみ',
      '社团': 'サークル', '声优': '声優', '时长': '再生時間', '售价': '価格',
      '作品编号无效': '作品番号が無効です', '站点返回无效数据': 'サイトが無効なデータを返しました',
      '目录不存在': 'フォルダがありません', '此节点无法播放': 'この項目は再生できません',
      '音轨数据无效': 'トラックデータが無効です',
    },
    'ko': {
      '日本同人音声资料库，支持推荐、搜索、标签筛选与目录播放': '일본 동인 음성 아카이브. 추천, 검색, 태그, 폴더 재생 지원',
      '推荐': '추천', '发售': '발매일', '下载量': '다운로드', '只看有字幕': '자막 있는 항목만',
      '社团': '서클', '声优': '성우', '时长': '재생 시간', '售价': '가격',
      '作品编号无效': '작품 번호가 올바르지 않습니다', '站点返回无效数据': '사이트가 잘못된 데이터를 반환했습니다',
      '目录不存在': '폴더가 없습니다', '此节点无法播放': '이 항목은 재생할 수 없습니다',
      '音轨数据无效': '트랙 데이터가 올바르지 않습니다',
    },
  },
});
})();
