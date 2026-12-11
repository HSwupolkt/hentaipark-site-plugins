(function () {
'use strict';

// PigAV（pigav.com）：PeerTube 实例，直接走 /api/v1 REST 接口。
// 列表 /api/v1/videos，搜索 /api/v1/search/videos，详情 /api/v1/videos/{uuid}。
// PeerTube 返回的 files[].fileUrl 是 HLS 依赖的私有字段，需要给请求头。
const BASES = ['https://pigav.com', 'https://pigav.ws'];
const PAGE_ORIGIN = BASES[0];
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const DEFAULT_COUNT = 24;
const SORTS = [
  {key: 'recentlyAdded', label: '最新', sort: '-publishedAt'},
  {key: 'hot', label: '热门', sort: '-views'},
  {key: 'trending', label: '趋势', sort: '-trending'},
];

function textOf(value) {
  return String(value == null ? '' : value).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}
function abs(value) {
  const s = String(value || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  return PAGE_ORIGIN + (s.charAt(0) === '/' ? s : '/' + s);
}
function pageOf(value) {
  return Math.max(1, Math.floor(Number(value) || 1));
}
function startOf(page) {
  return (page - 1) * DEFAULT_COUNT;
}
function thumbOf(video) {
  const thumbs = Array.isArray(video.thumbnailPath) ? video.thumbnailPath : [];
  const pick = thumbs.find(path => /\/(?:default|720|480|360)\.(?:jpg|jpeg|png|webp)$/i.test(path)) || thumbs[0];
  return pick ? abs(pick) : '';
}
async function api(app, path) {
  let lastError = null;
  for (const base of BASES) {
    if (!/^https?:\/\//i.test(base)) continue;
    try {
      const data = await app.http.json(base + path, {
        timeout: 20000,
        headers: {'User-Agent': UA, Accept: 'application/json', Referer: base + '/'},
      });
      if (data) return data;
    } catch (error) {
      lastError = error;
      if (error && error.code === 'NOT_FOUND') continue;
    }
  }
  if (lastError && lastError.code === 'NOT_FOUND') throw Park.error('NOT_FOUND', '视频不存在或已下架');
  throw Park.error('NETWORK', '网络连接失败，请稍后重试');
}
function itemsOf(data) {
  return Array.isArray(data && data.data) ? data.data : Array.isArray(data) ? data : [];
}
function itemOf(video) {
  const id = String(video.shortUUID || video.uuid || video.id || '');
  if (!id) return null;
  const account = video.channel && (video.channel.displayName || video.channel.name);
  return {
    id,
    title: String(video.name || '').trim() || id,
    subtitle: account ? String(account) : '',
    cover: thumbOf(video),
    coverAspect: 16 / 9,
    mediaKind: 'video',
    url: PAGE_ORIGIN + '/w/' + String(video.shortUUID || video.uuid || id),
  };
}
function playerOf(html) {
  let m = /var\s+player_aaaa\s*=\s*(\{[\s\S]*?\})\s*<\/script>/.exec(html);
  if (m) {
    try { return JSON.parse(m[1]); } catch (_) {}
  }
  m = /const\s+source\s*=\s*["']([^"']+)["']/.exec(html);
  return m ? {url: m[1]} : null;
}

Park.register({
  key: 'pigav',
  name: 'PigAV',
  version: '0.1.0',
  minAppVersion: '0.13.3',
  apiVersion: 2,
  type: 'video',
  category: 'adult',
  color: '#EC407A',
  language: 'en',
  homepage: PAGE_ORIGIN,
  description: 'PigAV：PeerTube 实例，最新、热门、趋势与关键词搜索，支持多码率 HLS 播放',
  domains: ['pigav.com', 'pigav.ws'],
  linkPatterns: ['pigav\\.(?:com|ws)/(?:w|videos/watch)/([0-9a-f-]{20,})'],
  idPattern: '^([0-9a-zA-Z-]{10,})$',
  idExample: '8f1c6e0c-0f1a-4a4e-9f39-6d2b3f0a7c21',
  imageHeaders: {Referer: PAGE_ORIGIN + '/', 'User-Agent': UA},
  network: {
    mode: 'auto',
    vpnHint: true,
    headers: {'User-Agent': UA, Accept: 'application/json', Referer: PAGE_ORIGIN + '/'},
  },
  media: {mode: 'native', scope: 'session', origin: PAGE_ORIGIN},
  defaultFeed: 'recentlyAdded',
  feeds: SORTS.map(row => ({key: row.key, label: row.label})),
  searchHint: '搜索视频标题或频道（PeerTube 接口）',

  async feed(key, request = {}) {
    const sort = (SORTS.find(row => row.key === key) || SORTS[0]).sort;
    const page = pageOf(request.page);
    const data = await api(this, '/api/v1/videos?count=' + DEFAULT_COUNT + '&start=' + startOf(page) + '&sort=' + encodeURIComponent(sort));
    const items = itemsOf(data).map(itemOf).filter(Boolean);
    const total = Number(data && data.total) || 0;
    const hasNext = total ? startOf(page) + DEFAULT_COUNT < total : items.length >= DEFAULT_COUNT;
    return {items, page, hasNext, ...(hasNext ? {cursor: String(page + 1)} : {})};
  },

  async search(request = {}) {
    const keyword = String(request.keyword || '').trim();
    const page = pageOf(request.page);
    if (!keyword) return {items: [], page: 1, hasNext: false};
    const data = await api(this, '/api/v1/search/videos?search=' + encodeURIComponent(keyword) + '&count=' + DEFAULT_COUNT + '&start=' + startOf(page));
    const items = itemsOf(data).map(itemOf).filter(Boolean);
    const total = Number(data && data.total) || 0;
    const hasNext = total ? startOf(page) + DEFAULT_COUNT < total : items.length >= DEFAULT_COUNT;
    return {items, page, hasNext, ...(hasNext ? {cursor: String(page + 1)} : {})};
  },

  async detail(id) {
    const value = String(id || '').trim();
    if (!value) throw Park.error('NOT_FOUND', '视频不存在或已下架');
    const video = await api(this, '/api/v1/videos/' + encodeURIComponent(value));
    if (!video || !video.uuid) throw Park.error('NOT_FOUND', '视频不存在或已下架');
    const channel = video.channel || {};
    const tags = Array.isArray(video.tags) ? video.tags.filter(Boolean).map(String) : [];
    const desc = textOf(video.description || '');
    const duration = Number(video.duration) || 0;
    return {
      id: String(video.shortUUID || video.uuid),
      title: String(video.name || '').trim() || value,
      subtitle: channel.displayName ? String(channel.displayName) : 'PigAV',
      cover: thumbOf(video),
      coverAspect: 16 / 9,
      mediaKind: 'video',
      language: video.language && video.language.id ? String(video.language.id) : 'en',
      description: desc,
      url: PAGE_ORIGIN + '/w/' + String(video.shortUUID || video.uuid),
      ...(video.publishedAt ? {publishedAt: String(video.publishedAt).slice(0, 10)} : {}),
      ...(duration ? {duration: duration} : {}),
      tags: tags.length
        ? [{namespace: 'tag', label: '标签', tags: tags.slice(0, 20).map(name => ({name, keyword: name}))}]
        : [],
      singleChapterId: '_',
    };
  },

  async videos(id) {
    const value = String(id || '').trim();
    if (!value) throw Park.error('NOT_FOUND', '视频不存在或已下架');
    const video = await api(this, '/api/v1/videos/' + encodeURIComponent(value));
    if (!video || !video.uuid) throw Park.error('NOT_FOUND', '视频不存在或已下架');
    const files = Array.isArray(video.files) ? video.files.filter(file => file && file.fileUrl) : [];
    const labelOf = file => {
      const res = Number(file.resolution && file.resolution.id) || 0;
      if (res >= 1080) return '1080p';
      if (res >= 720) return '720p';
      if (res >= 480) return '480p';
      if (res >= 360) return '360p';
      return '原画';
    };
    webfiles.sort((a, b) => (Number(b.resolution && b.resolution.id) || 0) - (Number(a.resolution && a.resolution.id) || 0));
    const out = webfiles.map((file, index) => ({
      url: abs(file.fileUrl),
      label: labelOf(file),
      ...(index === 0 ? {preferred: true} : {}),
      format: 'hls',
      headers: {Referer: PAGE_ORIGIN + '/', 'User-Agent': UA},
    }));
    if (!out.length) throw Park.error('UNSUPPORTED', '该视频没有可用的播放文件');
    return out;
  },
});
})();
