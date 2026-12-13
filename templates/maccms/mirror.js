// <mirror-core>
// MacCMS / 苹果CMS 站点的共用线路核心。
// 由 tools/sync-maccms.mjs 注入到自包含插件中，不能直接运行。
let activeMirror = '';
const MIRROR_STATE_KEY = '__MIRROR_STATE_KEY__';
const MIRROR_HOSTS = __MIRROR_HOSTS__;
const MIRROR_DEFAULT = __MIRROR_DEFAULT__;
const MIRROR_HEADERS = __MIRROR_HEADERS__;
const cache = new Map();
const MIRROR_CACHE = cache;
const MIRROR_RETRY_CODES = new Set([
  'NETWORK', 'TIMEOUT', 'CONNECT_TIMEOUT', 'RECEIVE_TIMEOUT', 'SEND_TIMEOUT',
  'DNS', 'CONNECTION', 'RESPONSE_STREAM',
]);


function confirmError(error, home) {
  if (error && error.code === 'CONFIRM_REQUIRED') {
    return Park.error('CLOUDFLARE', '站点验证暂未完成', {url: home || ''});
  }
  return null;
}

function canSwitchMirror(error) {
  if (!error) return false;
  if (MIRROR_RETRY_CODES.has(error.code)) return true;
  if (error.code === 'HTTP' && ([403, 410, 429, 466].includes(Number(error.status)) || Number(error.status) >= 500)) return true;
  return MIRROR_RETRY_CODES.has(error.reason) || MIRROR_RETRY_CODES.has(error.failureReason);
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

// auto：上次成功 → 默认 → 其余线路；固定：只走用户选择的那一条，不再偷偷换线。
function mirrorOrder(app) {
  const preferred = app && app.config ? String(app.config.mirror || app.config.domain || '') : '';
  if (preferred && preferred !== 'auto') {
    return MIRROR_HOSTS.indexOf(preferred) >= 0 ? [preferred] : [MIRROR_DEFAULT];
  }
  const stored = app && app.store && typeof app.store.get === 'function'
    ? String(app.store.get(MIRROR_STATE_KEY, '') || '')
    : '';
  const list = [];
  for (const host of [stored, MIRROR_DEFAULT].concat(MIRROR_HOSTS)) {
    if (MIRROR_HOSTS.indexOf(host) >= 0 && list.indexOf(host) < 0) list.push(host);
  }
  return list.length ? list : MIRROR_HOSTS.slice();
}

async function fetchHtml(app, path) {
  let lastError = null;
  for (const host of mirrorOrder(app)) {
    try {
      const html = await app.http.text(host + path, {
        timeout: 20000,
        headers: MIRROR_HEADERS,
      });
      if (!html || html.length < 200) throw Park.error('PARSE', '站点返回内容为空');
      if (/Just a moment|cf-chl|Attention Required|验证您是人类|安全验证|人机验证|_cf_chl_opt/i.test(html.slice(0, 65536))) {
        throw Park.error('CLOUDFLARE', '站点要求人机验证', {url: host + '/'});
      }
      activeMirror = host;
      if (app.store && typeof app.store.set === 'function') app.store.set(MIRROR_STATE_KEY, host);
      return {html, host};
    } catch (error) {
      const confirmed = confirmError(error, MIRROR_DEFAULT);
      if (confirmed) throw confirmed;
      lastError = error;
      if (error && error.code === 'NOT_FOUND' && !isDetailPath(path)) { lastError = Park.error('NETWORK', '分类页暂时无法读取'); continue; }
      if (!canSwitchMirror(error)) throw error;
    }
  }
  const statusMapped = httpStatusError(lastError, MIRROR_DEFAULT, path);
  if (statusMapped) throw statusMapped;
  if (lastError && lastError.code) throw lastError;
  throw Park.error('NETWORK', '网络连接失败，请稍后重试');
}

function resetMirrorState() {
  activeMirror = '';
  MIRROR_CACHE.clear();
}
// </mirror-core>
