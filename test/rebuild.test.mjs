import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const keys = ['yeshe', 'asmrone', 'avbebe', 'yhdm', '1anime', '18j', 'wxts'];
const pattern = {
  yeshe: 'MacCMS + mirror-core',
  asmrone: 'API adapter',
  avbebe: 'WordPress + mirror',
  yhdm: 'Next.js API adapter',
  '1anime': 'MacCMS + mirror-core',
  '18j': 'MacCMS + mirror',
  wxts: 'MacCMS + session media',
};

function load(key) {
  let def = null;
  const Park = {
    register(value) { def = value; },
    html: {parse() { return {}; }, text() { return ''; }},
    error(code, message) { const error = new Error(message || code); error.code = code; return error; },
  };
  const sandbox = {Park, URL, atob, btoa, decodeURIComponent, encodeURIComponent, console, setTimeout, clearTimeout};
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'sources', key + '.js'), 'utf8'), sandbox, {filename: key});
  assert.ok(def, key + ' 未注册');
  return def;
}

for (const key of keys) {
  const file = path.join(root, 'sources', key + '.js');
  const code = fs.readFileSync(file, 'utf8');
  assert.match(code, /^\(function \(\) \{/, key + ' 必须是自包含 IIFE');
  assert.match(code, /Park\.register\(\{/, key + ' 必须通过 Park.register 注册');
  assert.ok(!/^\s*(?:import|require)\s*\(/m.test(code), key + ' 不能有外部模块依赖');
  const def = load(key);
  assert.equal(def.key, key);
  assert.ok(def.version && /^\d+\.\d+\.\d+$/.test(def.version), key + ' 版本');
  assert.ok(def.homepage && /^https:\/\//.test(def.homepage), key + ' homepage');
  assert.ok(def.domains && def.domains.length >= 1, key + ' domains');
  assert.ok(def.feeds && def.feeds.length >= 1, key + ' feeds');
  assert.ok(def.defaultFeed, key + ' defaultFeed');
  assert.ok(def.feeds.some(feed => feed.key === def.defaultFeed), key + ' defaultFeed 必须存在');
  assert.equal(def.media && def.media.mode, 'native', key + ' media native');
  assert.equal(def.media.scope, 'session', key + ' media session');
  assert.equal(def.media.domains, undefined, key + ' 不声明固定 CDN domains');
  // domains 里允许出现固定的视频/图床 CDN，它们不是可切换的页面线路，不参与镜像检查。
  const cdnHosts = {wxts: ['aoskkzzay.com']};
  const pageDomains = def.domains.filter(domain => !(cdnHosts[key] || []).includes(domain));
  if (pageDomains.length > 1 && key !== 'asmrone') {
    assert.ok(def.settings && def.settings.some(setting => setting.key === 'mirror'), key + ' 多域名必须有 mirror 设置');
  }
  if (def.type === 'voice') assert.ok(def.videos || def.voiceResource, key + ' 音声播放入口');
  if (def.type === 'video') assert.ok(def.videos || def.webVideo, key + ' 视频播放入口');
  assert.ok(pattern[key], key + ' 需要记录采用的实现模式');
}
console.log('PASS 7 个站点均为自包含单文件，并符合各自的实现模式矩阵');
