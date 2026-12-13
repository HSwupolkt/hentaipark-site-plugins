import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

// 与 单文件插件实现 相同的仓库布局：
// 一个站点一个 sources/<key>.js，没有 sites/<key>/plugin.js 目录副本。
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const index = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8'));
const files = fs.readdirSync(path.join(root, 'sources'), {withFileTypes: true})
  .filter(entry => entry.isFile() && entry.name.endsWith('.js') && !entry.name.startsWith('_'))
  .map(entry => entry.name)
  .sort((a, b) => a.localeCompare(b));

assert.equal(fs.existsSync(path.join(root, 'sites')), false, '旧的 sites/<key>/plugin.js 目录应已移除');
assert.deepEqual(files.map(file => file.replace(/\.js$/, '')), index.sources.map(source => source.key), 'sources/ 与 index.json 的 key 必须一一对应');
assert.deepEqual(index.sources.map(source => source.key), [...index.sources.map(source => source.key)].sort((a, b) => a.localeCompare(b)), 'index.json 必须按 key 排序');

for (const file of files) {
  const key = file.replace(/\.js$/, '');
  const source = fs.readFileSync(path.join(root, 'sources', file), 'utf8');
  assert.match(source, /\(function\s*\(\)\s*\{/, `${key}: 应使用自包含 IIFE`);
  assert.match(source, /Park\.register\(\{/, `${key}: 应直接 Park.register({...})`);
  assert.match(source, new RegExp(`key:\\s*'${key}'`), `${key}: manifest.key 必须等于文件名`);
  assert.match(source, /version:\s*'\d+\.\d+\.\d+'/, `${key}: manifest.version 必须是三段版本`);
  assert.match(source, /description(?:,|:\s*['"`])/, `${key}: manifest 缺 description`);
  assert.doesNotMatch(source, /\bPark\.(?:ui|player)\b/, `${key}: 插件只写站点规则，不改界面/播放器`);
}

console.log(`PASS 仓库布局：sources/ 下 ${files.length} 个自包含脚本，无 sites/<key>/ 目录副本`);
