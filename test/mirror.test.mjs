import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

function loadPlugin(file) {
  let def = null;
  const Park = {
    register(value) { def = value; },
    html: {
      parse() { return {querySelector: () => null, querySelectorAll: () => []}; },
      text() { return ''; },
      unescape(value) { return String(value || ''); },
    },
    error(code, message) {
      const error = new Error(message || code);
      error.code = code;
      return error;
    },
  };
  const sandbox = {Park, URL, atob, btoa, decodeURIComponent, encodeURIComponent, console, setTimeout, clearTimeout};
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(file, 'utf8'), sandbox, {filename: file});
  return def;
}

function mirrorContext(config = {}, fail = true) {
  const seen = [];
  const store = new Map();
  const ctx = {
    config,
    seen,
    store: {
      get(key, fallback) { return store.has(key) ? store.get(key) : fallback; },
      set(key, value) { store.set(key, value); },
    },
    http: {
      async text(url) {
        seen.push(String(url));
        if (fail) throw Object.assign(new Error('network'), {code: 'NETWORK'});
        return '<html><body>' + '<div class="module-item"></div>'.repeat(40) + '</body></html>';
      },
      async json() { throw Object.assign(new Error('network'), {code: 'NETWORK'}); },
    },
  };
  return ctx;
}

for (const [key, defaultHost] of [['yeshe', 'https://yeshezy2.com'], ['1anime', 'https://1anime2026.pro']]) {
  const def = loadPlugin(path.join(root, 'sources', key + '.js'));
  assert.equal(def.settings?.[0]?.key, 'mirror', key + ' 设置 key');
  assert.equal(def.settings?.[0]?.label, '访问线路', key + ' 设置名称');
  assert.equal(def.settings?.[0]?.default, 'auto', key + ' 默认自动');
  assert.ok(def.settings[0].values.length > 1, key + ' 有可切换线路');
  assert.equal(typeof def.onSettingsChanged, 'function', key + ' 设置变更清理缓存');
  assert.equal(def.media.origin, defaultHost, key + ' 媒体权限固定使用默认主域');

  const auto = mirrorContext({mirror: 'auto'});
  await assert.rejects(() => def.feed.call(auto, 'video', {page: 1}), /network|网络|站点/);
  assert.ok(auto.seen[0].startsWith(defaultHost), key + ' 自动模式先走默认线路：' + auto.seen[0]);
  assert.ok(new Set(auto.seen.map(url => new URL(url).origin)).size > 1, key + ' 自动模式会尝试备用线路');

  const stored = mirrorContext({mirror: 'auto'});
  stored.store.set(key + ':mirror', def.settings[0].values[2].value);
  await assert.rejects(() => def.feed.call(stored, 'video', {page: 1}), /network|网络|站点/);
  assert.ok(stored.seen[0].startsWith(def.settings[0].values[2].value), key + ' 自动模式优先上次成功线路');

  const fixedHost = def.settings[0].values.find(row => row.value !== 'auto').value;
  const fixed = mirrorContext({mirror: fixedHost});
  await assert.rejects(() => def.feed.call(fixed, 'video', {page: 1}), /network|网络|站点/);
  assert.ok(fixed.seen.every(url => url.startsWith(fixedHost)), key + ' 固定模式不切换到其他线路');

  const legacy = mirrorContext({domain: fixedHost});
  await assert.rejects(() => def.feed.call(legacy, 'video', {page: 1}), /network|网络|站点/);
  assert.ok(legacy.seen.every(url => url.startsWith(fixedHost)), key + ' 兼容旧 domain 设置');
}

const avbebe = loadPlugin(path.join(root, 'sources/avbebe.js'));
assert.equal(avbebe.settings?.[0]?.key, 'mirror');
assert.equal(avbebe.settings[0].default, 'auto');
assert.ok(avbebe.settings[0].values.some(row => row.value === 'https://avbebe.com'));
assert.equal(avbebe.media.origin, 'https://avbebe.org');
const avFixed = mirrorContext({mirror: 'https://avbebe.com'});
await assert.rejects(() => avbebe.feed.call(Object.assign(avFixed, avbebe), 'new', {page: 1}), /network|网络|站点/);
assert.ok(avFixed.seen.every(url => url.startsWith('https://avbebe.com')), 'AVBEBE 固定线路不切换到主域');


console.log('PASS 多域名站点统一使用 auto/固定线路、默认优先、网络错误换线与设置变更清理');
