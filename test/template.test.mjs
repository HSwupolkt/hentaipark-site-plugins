import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const engines = JSON.parse(fs.readFileSync(path.join(root, 'engines.json'), 'utf8'));
const files = fs.readdirSync(path.join(root, 'sources'), {withFileTypes: true})
  .filter(entry => entry.isFile() && entry.name.endsWith('.js'))
  .map(entry => entry.name.replace(/\.js$/, ''))
  .sort();

for (const [name, engine] of Object.entries(engines)) {
  assert.ok(Array.isArray(engine.sites) && engine.sites.length >= 2, `${name} 至少要有两个同引擎站点才允许模板化`);
  assert.ok(fs.existsSync(path.join(root, engine.template)), `${name} 模板不存在`);
  for (const key of engine.sites) {
    const source = fs.readFileSync(path.join(root, 'sources', key + '.js'), 'utf8');
    assert.ok(source.includes('// <mirror-core>'), `${key} 未使用 ${name} 模板`);
  }
}

const templated = new Set(Object.values(engines).flatMap(engine => engine.sites));
for (const key of files) {
  if (templated.has(key)) continue;
  const source = fs.readFileSync(path.join(root, 'sources', key + '.js'), 'utf8');
  assert.ok(!source.includes('// <mirror-core>'), `${key} 不是同引擎站点，不应套用模板`);
}
console.log(`PASS 模板只用于 ${[...templated].join('、')} 两个同引擎站点，其他站点保持手写`);
