import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const index = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8'));
const expectedDomains = {
  yeshe: '成人视频', asmrone: '音声', avbebe: 'JAV', yhdm: '里番', '1anime': '里番',
  '18j': '成人视频', hjw01: '吃瓜',
  wxts: '成人视频',
};
const expectedNames = {
  yeshe: '夜社', asmrone: 'ASMR.ONE', avbebe: 'AVBEBE', yhdm: '樱花动漫',
  '1anime': '第一动漫', '18j': '18J.TV',
  hjw01: '海角网', wxts: '无限臀山',
};

assert.equal(index.sources.length, 8);
for (const source of index.sources) {
  assert.equal(source.name, expectedNames[source.key], source.key + ' 名称');
  assert.equal(source.appDomain, expectedDomains[source.key], source.key + ' 软件域');
  assert.match(source.url, new RegExp(`/sources/${source.key}\\.js$`));
  const body = fs.readFileSync(path.join(root, source.file));
  assert.equal(crypto.createHash('sha256').update(body).digest('hex'), source.sha256, source.key + ' SHA-256');
  const code = body.toString('utf8');
  assert.match(code, new RegExp(`version: '${source.version.replace(/\./g, '\\.')}'`), source.key + ' 版本');
  assert.match(code, new RegExp(`category: '${source.category}'`), source.key + ' category');
  assert.match(code, new RegExp(`type: '${source.type}'`), source.key + ' type');
}

const read = key => fs.readFileSync(path.join(root, 'sources', key + '.js'), 'utf8');
const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
assert.doesNotMatch(readme, /&#8203;|\u200b/, 'README 不能含零宽字符，否则复制脚本地址会 404');
assert.doesNotMatch(readme, /## 单站直链/, '单站直链区块已删除，链接只保留在表格中');
assert.doesNotMatch(readme, /## 编写模式/, '编写模式区块已删除');
assert.match(readme, /<th width="138">站点<\/th><th width="138">所属域<\/th><th>脚本<\/th>/, '表格应回滚为站点/所属域/脚本三列');
for (const source of index.sources) {
  assert.ok(readme.includes(source.url), source.key + ' 的单站直链必须完整出现在 README');
  assert.ok(readme.includes('<td><code>' + source.url + '</code></td>'), source.key + ' 的脚本列必须放完整直链');
  assert.ok(readme.includes('<td width="138" nowrap><strong>' + source.name + '</strong></td>'), source.key + ' 的站点列缺失');
  assert.ok(readme.includes('<td width="138" nowrap>' + source.appDomain + '</td>'), source.key + ' 的所属域列缺失');
}
assert.match(read('hjw01'), /type: 'article'/);
assert.match(read('hjw01'), /category: 'feed'/);
assert.match(read('hjw01'), /const FEEDS = \[[\s\S]*?'海角首页'[\s\S]*?'海角热门'[\s\S]*?'今日更新'[\s\S]*?'海角原创'[\s\S]*?'海角乱伦'[\s\S]*?'热门吃瓜'[\s\S]*?'网黄精品'[\s\S]*?'AI短剧'[\s\S]*?'绿帽淫妻'/);
assert.match(read('hjw01'), /blocks\.push\(\{type: 'text', text:/);
assert.match(read('hjw01'), /imageDecrypt:/);
assert.match(read('18j'), /media: \{mode: 'native'/);
assert.match(read('wxts'), /media: \{mode: 'native'/);
assert.match(read('avbebe'), /const BASE = 'https:\/\/avbebe\.org'/);
assert.match(read('avbebe'), /headers: \{Referer: activeHost \|\| BASE\}/);
assert.match(read('asmrone'), /voiceLanguageStatus:/);
assert.match(read('asmrone'), /voiceMediaForm:/);

console.log('PASS 8 个站点的索引、名称、软件域、版本、类型、分类、媒体模式和关键修复点');
