(function () {
'use strict';

// 樱花动漫（yhdmanime.com，Next.js）：公开 JSON 接口 + 签名播放票。
// 列表 /api/v1/content/list、详情 /api/v1/content/detail、选集 /api/v1/content/episodes、
// 播放 /api/v1/content/body（playback_sources 里是带 ticket 的 m3u8 地址，3 小时过期）。
const BASE = 'https://yhdmanime.com';
const UA = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Mobile Safari/537.36';
const PAGE_SIZE = 24;
const TTL = 10 * 60 * 1000;
const LIMIT = 16;

// 分类来自站点菜单树（level3 = 具体分类的 menu_id）。
const FEEDS = [
  {key: 'latest', label: '全部', level3: ''},
  {key: 'lifan_milk', label: '里番·巨乳', level3: '4799a8e60be17d53da1e275b'},
  {key: 'lifan_wife', label: '里番·人妻', level3: '0f13c4271fc19ce6caa2ab7b'},
  {key: 'lifan_ntr', label: '里番·NTR', level3: '153611034a2ce044d2f1aa8d'},
  {key: 'lifan_hypno', label: '里番·催眠', level3: '2b4fdff764682b96cfe0b081'},
  {key: 'lifan_unc', label: '里番·无码', level3: '9422893062075215e640306d'},
  {key: 'lifan_sub', label: '里番·中文字幕', level3: '01792b3288f93b5d92f9b8a1'},
  {key: 'lifan_2026', label: '2026年里番', level3: '80e35ec1f5bbedad4b486f91'},
  {key: 'doujin', label: '热门同人', level3: '27c5a648a4c9491f68d3752a'},
  {key: 'anime3d', label: '3D动画', level3: 'c6c27ee095dc853b44827857'},
  {key: 'cn3d', label: '国产3D剧情', level3: '1fef889143488694e549e41b'},
  {key: 'ai', label: 'AI动画', level3: '3e085671e5be19c2d974eab4'},
];

const cache = new Map();

// 播放端只认媒体清单：主清单（#EXT-X-STREAM-INF）会被判为不支持的格式，
// 所以这里把主清单解析成具体的媒体清单地址；探测失败一律回退原地址。
async function mediaListOf(app, url, referer) {
  let text = '';
  try {
    text = String(await app.http.text(url, {timeout: 12000, headers: {Referer: referer}}) || '');
  } catch (_) {
    return '';
  }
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

function absolute(value) {
  const raw = String(value || '').trim().replace(/^`+|`+$/g, '').replace(/&amp;/g, '&');
  if (!raw || /^(?:data:|javascript:|blob:|about:)/i.test(raw)) return '';
  if (/(?:^|\/)(?:blank|spacer|placeholder|loading|load)\.(?:gif|png|svg)(?:$|[?#])/i.test(raw)) return '';
  let url;
  try { url = new URL(raw, BASE + '/'); } catch (_) { return ''; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return '';
  if (/^(?:localhost|127\.|0\.0\.0\.0|\[::1\])$/i.test(url.hostname)) return '';
  return url.href;
}

function seconds(value) {
  const m = /^(\d{1,2}):(\d{1,2}):(\d{1,2})$/.exec(String(value || '').trim());
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : 0;
}

function dayOf(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || '').trim());
  return m ? m[1] + '-' + m[2] + '-' + m[3] : '';
}

function coverOf(row) {
  const video = row && row.video || {};
  const value = row && (row.cover_image || row.cover_imagey || row.cover || row.poster || row.image) ||
    video.cover_image || video.cover || video.poster || video.image || '';
  return absolute(value);
}

function toItem(row) {
  const id = String(row && row.id || '').trim();
  if (!/^[0-9a-f]{24}$/i.test(id)) return null;
  const video = row.video || {};
  const duration = seconds(video.duration);
  return {
    id,
    title: String(row.name || '').trim() || id,
    subtitle: [video.duration, String(row.published_at || '').slice(0, 10)].filter(Boolean).join(' · '),
    cover: coverOf(row),
    coverAspect: 0.75,
    mediaKind: 'video',
    url: BASE + '/video-player/' + id,
    uploaded: dayOf(row.published_at),
    duration,
    views: Number(row.watch_num) || 0,
    likes: Number(row.like_num) || 0,
  };
}

function pickEpisode(list, episodeId, fallbackId) {
  const key = String(episodeId == null ? '' : episodeId);
  if (!list.length) return {detail_id: fallbackId, name: '1', index: 1};
  const byId = list.find(row => String(row.detail_id) === key);
  if (byId) return byId;
  const index = Number(key);
  if (Number.isInteger(index) && index >= 1) {
    return list.find(row => Number(row.index) === index) || list[index - 1] || list[0];
  }
  return list[0];
}

Park.register({
  key: 'yhdm',
  name: '樱花动漫',
  version: '0.2.9',
  minAppVersion: '0.13.3',
  apiVersion: 2,
  type: 'video',
  category: 'anime',
  color: '#F06292',
  language: 'zh',
  homepage: BASE,
  description: '樱花动漫（里番、同人、3D 动画），按原站分类浏览，支持搜索与在线播放',
  domains: ['yhdmanime.com'],
  linkPatterns: ['yhdmanime\\.com/video-player/([0-9a-f]{24})'],
  idPattern: '^([0-9a-f]{24})$',
  idExample: '69ef2d60e6d22866e60ee466',
  imageHeaders: {Referer: BASE + '/', 'User-Agent': UA},
  network: {
    mode: 'auto',
    vpnHint: true,
    headers: {'User-Agent': UA, 'Referer': BASE + '/', 'Accept-Language': 'zh-CN,zh;q=0.9'},
  },
  media: {mode: 'native', scope: 'session', origin: BASE, referrerDomains: ['yhdmanime.com']},
  defaultFeed: 'latest',
  feeds: FEEDS.map(feed => ({key: feed.key, label: feed.label})),
  searchHint: '搜索作品名、角色名或标签；也可直接粘贴作品链接',

  async request(path, params) {
    let payload;
    try {
      payload = await this.http.json(BASE + path, {
        params,
        timeout: 20000,
        headers: {Referer: BASE + '/', Accept: 'application/json'},
      });
    } catch (error) {
      if (error && error.code === 'NOT_FOUND') throw Park.error('NOT_FOUND', '作品不存在或已下架');
      if (error && error.code === 'CONFIRM_REQUIRED') {
        throw Park.error('CLOUDFLARE', '站点验证暂未完成', {url: BASE + '/'});
      }
      if (error && error.code === 'HTTP' && [403, 429].includes(Number(error.status))) {
        throw Park.error('CLOUDFLARE', '站点拒绝访问（HTTP 403），请在应用内完成验证后重试', {url: BASE + '/'});
      }
      if (error && error.code === 'HTTP' && Number(error.status) === 410) {
        throw Park.error('NOT_FOUND', '内容已下架（HTTP 410）');
      }
      throw error;
    }
    if (!payload || typeof payload !== 'object') throw Park.error('PARSE', '站点返回数据格式异常');
    if (Number(payload.code) !== 0) {
      const message = String(payload.msg || '');
      if (/不存在|已下架|删除/.test(message)) throw Park.error('NOT_FOUND', '作品不存在或已下架');
      throw Park.error('HTTP', '站点接口返回错误：{value0}', {params: {value0: message || String(payload.code)}});
    }
    return payload.data || {};
  },

  async pageOf(params, page) {
    const data = await this.request('/api/v1/content/list', {
      content_type: 1,
      page,
      page_size: PAGE_SIZE,
      sort: 'latest',
      ...params,
    });
    const raw = Array.isArray(data.list) ? data.list : [];
    const items = [];
    const seenIds = new Set();
    for (const row of raw) {
      const item = toItem(row);
      if (!item || seenIds.has(item.id)) continue;
      seenIds.add(item.id);
      items.push(item);
    }
    const total = Number(data.total) || 0;
    const hasNext = data.has_more === undefined || data.has_more === null
      ? page * PAGE_SIZE < total
      : Boolean(data.has_more);
    return {
      items,
      page,
      ...(total ? {total} : {}),
      hasNext,
      ...(hasNext ? {cursor: String(page + 1)} : {}),
    };
  },

  async feed(key, request = {}) {
    const feed = FEEDS.find(row => row.key === key);
    if (!feed) throw Park.error('CONFIG', '未知列表');
    const page = Math.max(1, Math.floor(Number(request.page) || 1));
    const params = {};
    if (feed.level3) params.level3 = feed.level3;
    return this.pageOf(params, page);
  },

  async search(request = {}) {
    const keyword = String(request.keyword || '').trim();
    const page = Math.max(1, Math.floor(Number(request.page) || 1));
    if (!keyword) return {items: [], page: 1, hasNext: false};
    return this.pageOf({keyword}, page);
  },

  async detail(id) {
    const data = await this.request('/api/v1/content/detail', {id: String(id), content_type: 1});
    const content = data.content;
    if (!content || !content.id) throw Park.error('NOT_FOUND', '作品不存在或已下架');
    let episodes = [];
    try {
      episodes = await this.episodesOf(content.resource_id);
    } catch (_) {
      episodes = [];
    }
    cache.set(String(id), {time: Date.now(), content, episodes});
    while (cache.size > LIMIT) cache.delete(cache.keys().next().value);
    const video = content.video || {};
    const tags = (content.tags || []).map(tag => String(tag && tag.name || '').trim()).filter(Boolean);
    return {
      id: String(content.id),
      title: String(content.name || '').trim() || String(content.id),
      subtitle: [video.duration, dayOf(content.published_at)].filter(Boolean).join(' · '),
      cover: coverOf(content),
      coverAspect: 0.75,
      mediaKind: 'video',
      url: BASE + '/video-player/' + content.id,
      description: String(content.description || '').trim(),
      uploaded: dayOf(content.published_at),
      duration: seconds(video.duration),
      views: Number(content.watch_num) || 0,
      likes: Number(content.like_num) || 0,
      tags: tags.length
        ? [{namespace: 'tag', label: '标签', tags: tags.map(name => ({name, keyword: name}))}]
        : [],
      chapters: episodes.length > 1
        ? episodes.map((row, index) => ({id: String(row.detail_id), title: String(row.name || ('第' + (index + 1) + '集'))}))
        : null,
    };
  },

  async videos(id, episodeId) {
    const content = await this.contentOf(id);
    const episodes = content.episodes.length ? content.episodes : await this.episodesOf(content.content.resource_id);
    const episode = pickEpisode(episodes, episodeId, content.content.resource_id);
    const body = await this.request('/api/v1/content/body', {
      resource_id: content.content.resource_id,
      detail_id: episode.detail_id || content.content.resource_id,
      content_type: 1,
    });
    const sources = (Array.isArray(body.playback_sources) ? body.playback_sources : [])
      .filter(row => row && /^\/[^/]/.test(String(row.url || '').trim()));
    if (!sources.length) {
      if (Number(body.access) === 2) throw Park.error('LOGIN_REQUIRED', '该作品需要购买或会员才能播放');
      throw Park.error('UNSUPPORTED', '该作品暂无可播放线路');
    }
    const source = sources.find(row => Number(row.codec) === 1) || sources[0];
    let url = absolute(source.url);
    // 播放地址是 /api/v1/content/playback-playlist?ticket=... 这类无扩展名清单端点，
    // 按扩展名判断会漏掉 format，直连播放器把 m3u8 当普通文件打开就是 y10 Source error。
    const format = /\.m3u8(?:$|[?#])|m3u8\.php|playback-playlist/i.test(url)
      ? 'hls'
      : (/\.mp4(?:$|[?#])/i.test(url) ? 'mp4' : 'hls');
    if (format === 'hls') {
      const resolved = await mediaListOf(this, url, BASE + '/');
      if (resolved) url = resolved;
    }
    return [{
      url,
      format,
      label: '原画',
      preferred: true,
      headers: {Referer: BASE + '/'},
    }];
  },

  async episodesOf(resourceId) {
    const data = await this.request('/api/v1/content/episodes', {
      resource_id: String(resourceId),
      content_type: 1,
      page: 1,
      page_size: 200,
    });
    return Array.isArray(data.list) ? data.list : [];
  },

  async contentOf(id) {
    const key = String(id);
    const hit = cache.get(key);
    if (hit && Date.now() - hit.time < TTL) return hit;
    const data = await this.request('/api/v1/content/detail', {id: key, content_type: 1});
    const content = data.content;
    if (!content || !content.id) throw Park.error('NOT_FOUND', '作品不存在或已下架');
    let episodes = [];
    try {
      episodes = await this.episodesOf(content.resource_id);
    } catch (_) {
      episodes = [];
    }
    const entry = {time: Date.now(), content, episodes};
    cache.set(key, entry);
    while (cache.size > LIMIT) cache.delete(cache.keys().next().value);
    return entry;
  },

  i18n: {
    'en': {
      '樱花动漫（里番、同人、3D 动画），支持分类、搜索与在线播放': 'Sakura Anime (hentai, doujin and 3D animation) with categories, search and streaming',
      '全部': 'All', '里番·巨乳': 'Hentai · Big breasts', '里番·人妻': 'Hentai · Married woman',
      '里番·NTR': 'Hentai · NTR', '里番·催眠': 'Hentai · Hypnosis', '里番·无码': 'Hentai · Uncensored',
      '里番·中文字幕': 'Hentai · Chinese sub', '2026年里番': 'Hentai 2026', '热门同人': 'Popular doujin',
      '3D动画': '3D animation', '国产3D剧情': 'Chinese 3D', 'AI动画': 'AI animation',
      '未知列表': 'Unknown list', '作品不存在或已下架': 'This work does not exist or has been removed',
      '站点返回数据格式异常': 'The site returned invalid data',
      '该作品需要购买或会员才能播放': 'This work requires purchase or membership',
      '该作品暂无可播放线路': 'No playable source is available for this work',
    },
    'ja': {
      '樱花动漫（里番、同人、3D 动画），支持分类、搜索与在线播放': '桜アニメ（裏番・同人・3Dアニメ）。カテゴリ、検索、再生に対応',
      '全部': 'すべて', '里番·巨乳': '裏番・巨乳', '里番·人妻': '裏番・人妻', '里番·NTR': '裏番・NTR',
      '里番·催眠': '裏番・催眠', '里番·无码': '裏番・無修正', '里番·中文字幕': '裏番・中国語字幕',
      '2026年里番': '2026年裏番', '热门同人': '人気同人', '3D动画': '3Dアニメ', '国产3D剧情': '中国3D',
      'AI动画': 'AIアニメ', '未知列表': '不明なリスト',
      '作品不存在或已下架': '作品が存在しないか削除されました',
      '站点返回数据格式异常': 'サイトが無効なデータを返しました',
      '该作品需要购买或会员才能播放': 'この作品は購入または会員が必要です',
      '该作品暂无可播放线路': '再生可能なソースがありません',
    },
    'ko': {
      '樱花动漫（里番、同人、3D 动画），支持分类、搜索与在线播放': '사쿠라 애니메(야애니, 동인, 3D). 카테고리, 검색, 재생 지원',
      '全部': '전체', '里番·巨乳': '야애니 · 거유', '里番·人妻': '야애니 · 유부녀', '里番·NTR': '야애니 · NTR',
      '里番·催眠': '야애니 · 최면', '里番·无码': '야애니 · 무수정', '里番·中文字幕': '야애니 · 중문 자막',
      '2026年里番': '2026 야애니', '热门同人': '인기 동인', '3D动画': '3D 애니', '国产3D剧情': '중국 3D',
      'AI动画': 'AI 애니', '未知列表': '알 수 없는 목록',
      '作品不存在或已下架': '작품이 없거나 삭제되었습니다',
      '站点返回数据格式异常': '사이트가 잘못된 데이터를 반환했습니다',
      '该作品需要购买或会员才能播放': '이 작품은 구매 또는 멤버십이 필요합니다',
      '该作品暂无可播放线路': '재생 가능한 소스가 없습니다',
    },
  },
});
})();
