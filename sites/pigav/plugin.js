(function () {
'use strict';

// PigAV（pigav.com）：PeerTube 实例，直接使用标准 REST API。
// /api/v1/videos 列表，/api/v1/search/videos 搜索，/api/v1/videos/{uuid|shortUUID} 详情。
const BASE = 'https://pigav.com';
const API = BASE + '/api/v1';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const PAGE_SIZE = 24;
const FEEDS = [
  {key: 'latest', label: '最近更新', sort: '-publishedAt'},
  {key: 'music', label: '音乐', sort: '-publishedAt', category: 1},
  {key: 'films', label: '电影与动画', sort: '-publishedAt', category: 2},
  {key: 'vehicles', label: '车辆', sort: '-publishedAt', category: 3},
  {key: 'art', label: '艺术', sort: '-publishedAt', category: 4},
  {key: 'sports', label: '体育', sort: '-publishedAt', category: 5},
  {key: 'travels', label: '旅行', sort: '-publishedAt', category: 6},
  {key: 'gaming', label: '游戏', sort: '-publishedAt', category: 7},
  {key: 'people', label: '人物', sort: '-publishedAt', category: 8},
  {key: 'comedy', label: '喜剧', sort: '-publishedAt', category: 9},
  {key: 'entertainment', label: '娱乐', sort: '-publishedAt', category: 10},
  {key: 'news', label: '新闻', sort: '-publishedAt', category: 11},
  {key: 'education', label: '教育', sort: '-publishedAt', category: 12},
  {key: 'tech', label: '科技', sort: '-publishedAt', category: 13},
  {key: 'science', label: '科学', sort: '-publishedAt', category: 14},
  {key: 'society', label: '社会', sort: '-publishedAt', category: 15},
  {key: 'views', label: '最多观看', sort: '-views'},
  {key: 'likes', label: '最多点赞', sort: '-likes'},
  {key: 'duration', label: '时长排序', sort: '-duration'},
  {key: 'name', label: '标题排序', sort: 'name'},
];

function pageOf(value) {
  return Math.max(1, Math.floor(Number(value) || 1));
}
function abs(value) {
  let s = String(value || '').trim();
  if (!s) return '';
  if (s.startsWith('//')) return 'https:' + s;
  if (/^https?:\/\//i.test(s)) return s;
  return BASE + (s.charAt(0) === '/' ? s : '/' + s);
}
function pickPic(item) {
  return abs(item.thumbnailPath || item.previewPath || item.thumbnailUrl || '');
}
function durationText(seconds) {
  const total = Math.floor(Number(seconds) || 0);
  if (!total) return '';
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h ? h + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0') : m + ':' + String(s).padStart(2, '0');
}
function itemOf(video) {
  const id = String(video.shortUUID || video.uuid || video.id || '').trim();
  if (!id) return null;
  return {
    id,
    title: String(video.name || video.title || id),
    subtitle: durationText(video.duration),
    cover: pickPic(video),
    coverAspect: 1.33,
    mediaKind: 'video',
    url: BASE + '/w/' + id,
  };
}
async function api(app, path, params = {}) {
  const query = Object.keys(params)
    .filter(key => params[key] !== undefined && params[key] !== null && params[key] !== '')
    .map(key => encodeURIComponent(key) + '=' + encodeURIComponent(String(params[key])))
    .join('&');
  const url = API + path + (query ? '?' + query : '');
  let data;
  try {
    data = await app.http.json(url, {
      timeout: 20000,
      headers: {'User-Agent': UA, Referer: BASE + '/', Accept: 'application/json'},
    });
  } catch (error) {
    if (error && error.code === 'NOT_FOUND') throw Park.error('NOT_FOUND', '视频不存在或已下架');
    throw Park.error('NETWORK', '接口连接失败，请稍后重试');
  }
  if (!data) throw Park.error('PARSE', '接口返回内容为空');
  return data;
}
function listResult(data, page) {
  const raw = data && Array.isArray(data.data) ? data.data : [];
  const items = raw.map(itemOf).filter(Boolean);
  const total = Number(data && data.total) || 0;
  const hasNext = total ? page * PAGE_SIZE < total : items.length >= PAGE_SIZE;
  return {items, page, hasNext, ...(hasNext ? {cursor: String(page + 1)} : {})};
}
function mediaOf(video) {
  const playlists = Array.isArray(video.streamingPlaylists) ? video.streamingPlaylists : [];
  for (const playlist of playlists) {
    if (playlist && playlist.playlistUrl) {
      return {url: abs(playlist.playlistUrl), format: 'hls'};
    }
  }
  const files = Array.isArray(video.files) ? video.files : [];
  for (const file of files) {
    const url = file && (file.fileUrl || file.fileDownloadUrl);
    if (url) return {url: abs(url)};
  }
  return null;
}

Park.register({
  key: 'pigav',
  name: 'PigAV',
  version: '0.2.0',
  minAppVersion: '0.13.3',
  apiVersion: 2,
  type: 'video',
  category: 'adult',
  color: '#EC407A',
  language: 'zh',
  homepage: BASE,
  description: 'PigAV：PeerTube 视频站，按站点分类与排序浏览，支持搜索和浏览器 HLS 播放',
  domains: ['pigav.com', 'pigav.ws'],
  linkPatterns: ['pigav\\.(?:com|ws)/(?:w|videos/watch)/([A-Za-z0-9-]+)'],
  idPattern: '^([A-Za-z0-9-]{6,64})$',
  idExample: '8f3a2c4e-1b2d-4a5f-9c6e-7d8e9f0a1b2c',
  imageHeaders: {Referer: BASE + '/', 'User-Agent': UA},
  network: {
    mode: 'auto',
    vpnHint: true,
    headers: {'User-Agent': UA, Referer: BASE + '/', Accept: 'application/json,text/html;q=0.9'},
  },
  media: {mode: 'browser', scope: 'session', origin: BASE},
  defaultFeed: 'latest',
  feeds: FEEDS.map(feed => ({key: feed.key, label: feed.label})),
  searchHint: '搜索视频标题、标签或演员',

  async feed(key, request = {}) {
    const feed = FEEDS.find(row => row.key === key) || FEEDS[0];
    const page = pageOf(request.page);
    const data = await api(this, '/videos', {
      sort: feed.sort,
      count: PAGE_SIZE,
      start: (page - 1) * PAGE_SIZE,
      nsfw: 'true',
      ...(feed.category ? {category: feed.category} : {}),
    });
    return listResult(data, page);
  },

  async search(request = {}) {
    const keyword = String(request.keyword || '').trim();
    const page = pageOf(request.page);
    if (!keyword) return {items: [], page: 1, hasNext: false};
    const data = await api(this, '/search/videos', {
      search: keyword,
      count: PAGE_SIZE,
      start: (page - 1) * PAGE_SIZE,
      nsfw: 'true',
    });
    return listResult(data, page);
  },

  async detail(id) {
    const value = String(id || '').trim();
    if (!value) throw Park.error('NOT_FOUND', '视频不存在或已下架');
    const data = await api(this, '/videos/' + encodeURIComponent(value));
    const title = String(data.name || data.title || value);
    const tags = Array.isArray(data.tags) ? data.tags.filter(Boolean) : [];
    const actors = [];
    (Array.isArray(data.actors) ? data.actors : []).forEach(actor => {
      const name = String(actor && (actor.name || actor.displayName) || '').trim();
      if (name && !actors.includes(name)) actors.push(name);
    });
    const media = mediaOf(data);
    if (!media) throw Park.error('UNSUPPORTED', '该视频没有可用的播放地址');
    const description = String(data.description || '').trim();
    return {
      id: value,
      title,
      subtitle: durationText(data.duration) || 'PigAV',
      cover: pickPic(data),
      coverAspect: 1.33,
      mediaKind: 'video',
      language: 'zh',
      description,
      url: BASE + '/w/' + value,
      ...(data.publishedAt ? {publishedAt: String(data.publishedAt).slice(0, 10)} : {}),
      authors: actors.length ? actors.map(name => ({name})) : undefined,
      tags: tags.length
        ? [{namespace: 'tag', label: '标签', tags: tags.slice(0, 30).map(name => ({name, keyword: name}))}]
        : [],
      singleChapterId: '_',
    };
  },

  async videos(id) {
    const value = String(id || '').trim();
    if (!value) throw Park.error('NOT_FOUND', '视频不存在或已下架');
    const data = await api(this, '/videos/' + encodeURIComponent(value));
    const media = mediaOf(data);
    if (!media) throw Park.error('UNSUPPORTED', '该视频没有可用的播放地址');
    return [{
      url: media.url,
      label: '原画',
      preferred: true,
      ...(media.format ? {format: media.format} : {}),
    }];
  },
});
})();
