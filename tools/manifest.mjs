// 在隔离 VM 中读取 Park.register 的清单，不联网、不执行站点方法。
import fs from 'node:fs';
import vm from 'node:vm';

const METHOD_NAMES = [
  'feed', 'search', 'detail', 'chapter', 'textChapter',
  'videos', 'webVideo', 'filterOptions', 'comments',
  'resolveContentLink', 'searchLink',
];

function manifestStub() {
  let definition = null;
  const noop = () => '';
  const Park = {
    register(value) {
      if (!value || typeof value !== 'object') throw new Error('Park.register 必须传入对象');
      if (definition) throw new Error('一个脚本只能注册一个插件');
      definition = value;
    },
    html: {
      parse() { return {querySelector: () => null, querySelectorAll: () => []}; },
      text: noop,
      unescape: value => String(value || ''),
    },
    error(code, message) {
      const error = new Error(message || code);
      error.code = code;
      return error;
    },
  };
  return {Park, get definition() { return definition; }};
}

export function readManifest(file) {
  const stub = manifestStub();
  const sandbox = {
    Park: stub.Park,
    URL,
    URLSearchParams,
    TextDecoder,
    TextEncoder,
    atob,
    btoa,
    decodeURIComponent,
    encodeURIComponent,
    console: {log() {}, warn() {}, error() {}},
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(file, 'utf8'), sandbox, {filename: file});
  const definition = stub.definition;
  if (!definition) throw new Error('插件没有调用 Park.register');
  return definition;
}

export function capabilitiesOf(definition) {
  return Object.fromEntries(METHOD_NAMES
    .filter(name => typeof definition[name] === 'function')
    .map(name => [name, true]));
}

export function validateManifest(definition, file, keyFromPath) {
  const fail = message => {
    throw new Error(`${file}: ${message}`);
  };
  if (typeof definition.key !== 'string' || !/^[A-Za-z0-9_-]+$/.test(definition.key)) fail('key 必须是非空字母数字下划线短横线');
  if (keyFromPath && definition.key !== keyFromPath) fail(`key=${definition.key} 与目录 ${keyFromPath} 不一致`);
  for (const field of ['name', 'description', 'homepage']) {
    if (typeof definition[field] !== 'string' || !definition[field].trim()) fail(`${field} 不能为空`);
  }
  if (!/^\d+\.\d+\.\d+$/.test(String(definition.version || ''))) fail('version 必须是三段数字');
  if (!/^\d+\.\d+\.\d+$/.test(String(definition.minAppVersion || ''))) fail('minAppVersion 必须是三段数字');
  if (definition.apiVersion !== 2) fail('apiVersion 必须是 2');
  if (!['video', 'comic', 'novel', 'voice', 'article'].includes(definition.type)) fail(`未知 type=${definition.type}`);
  if (!['adult', 'jav', 'anime', 'asmr', 'gallery', 'feed', 'doujin', 'novel', 'hentai'].includes(definition.category)) fail(`未知 category=${definition.category}`);
  if (!Array.isArray(definition.domains) || !definition.domains.length) fail('domains 不能为空');
  for (const domain of definition.domains) {
    if (typeof domain !== 'string' || !domain.trim() || domain.includes('/') || domain.includes(':')) fail(`域名格式异常：${domain}`);
  }
  if (!Array.isArray(definition.feeds) || !definition.feeds.length) fail('feeds 不能为空');
  for (const feed of definition.feeds) {
    if (!feed || !/^[A-Za-z0-9_-]+$/.test(String(feed.key || ''))) fail('feed.key 格式异常');
    if (typeof feed.label !== 'string' || !feed.label.trim()) fail(`feed ${feed.key} 缺少 label`);
  }
  if (definition.defaultFeed && !definition.feeds.some(feed => feed.key === definition.defaultFeed)) fail('defaultFeed 不在 feeds 中');
  return definition;
}
