import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const index = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8'));

const check = spawnSync(process.execPath, ['tools/build-index.mjs', '--check'], {cwd: root, encoding: 'utf8'});
assert.equal(check.status, 0, check.stderr || check.stdout);

assert.equal(index.apiVersion, 2);
assert.ok(Array.isArray(index.sources) && index.sources.length > 0);
const keys = new Set();
for (const source of index.sources) {
  assert.ok(!keys.has(source.key), '重复 key：' + source.key);
  keys.add(source.key);
  assert.match(source.version, /^\d+\.\d+\.\d+$/);
  assert.match(source.minAppVersion, /^\d+\.\d+\.\d+$/);
  assert.match(source.sha256, /^[a-f0-9]{64}$/);
  assert.equal(source.file, `sites/${source.key}/plugin.js`);
  assert.ok(source.url.endsWith(`/${source.file}`));
  const file = path.join(root, source.file);
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'), source.sha256);
  const manifest = fs.readFileSync(file, 'utf8');
  assert.match(manifest, new RegExp(`version: '${source.version.replace(/\./g, '\\.')}'`));
  assert.match(manifest, new RegExp(`key: '${source.key}'`));
}
console.log(`PASS 发布索引：${index.sources.length} 个站点，key 唯一，SHA-256、版本与清单一致`);
