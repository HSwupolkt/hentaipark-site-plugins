import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const index = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8'));
const expectedDomains = {
  yeshe: '成人视频', asmrone: '音声', avbebe: 'JAV', yhdm: '里番', '1anime': '里番',
  niacg: '三次元美图', xchina: '成人视频', '18j': '成人视频', hjw01: '吃瓜',
  wxts: '成人视频', hdys: '成人视频', pigav: '成人视频', sttjg: '成人视频',
};
const expectedNames = {
  yeshe: '夜社', asmrone: 'ASMR.ONE', avbebe: 'AVBEBE', yhdm: '樱花动漫',
  '1anime': '第一动漫', niacg: 'NiACG', xchina: 'XChina', '18j': '18J.TV',
  hjw01: '海角网', wxts: '无限臀山', hdys: '花都影视', pigav: 'PigAV', sttjg: '爱妃视频',
};

assert.equal(index.sources.length, 13);
for (const source of index.sources) {
  assert.equal(source.name, expectedNames[source.key], source.key + ' 名称');
  assert.equal(source.appDomain, expectedDomains[source.key], source.key + ' 软件域');
  assert.match(source.url, new RegExp(`/sites/${source.key}/plugin\\.js$`));
  const body = fs.readFileSync(path.join(root, source.file));
  assert.equal(crypto.createHash('sha256').update(body).digest('hex'), source.sha256, source.key + ' SHA-256');
  const code = body.toString('utf8');
  assert.match(code, new RegExp(`version: '${source.version.replace(/\./g, '\\.')}'`), source.key + ' 版本');
  assert.match(code, new RegExp(`category: '${source.category}'`), source.key + ' category');
  assert.match(code, new RegExp(`type: '${source.type}'`), source.key + ' type');
}

const read = key => fs.readFileSync(path.join(root, 'sites', key, 'plugin.js'), 'utf8');
assert.match(read('niacg'), /const FEEDS = \[[\s\S]*?'COS'[\s\S]*?'套图'[\s\S]*?'里番'[\s\S]*?'3D'[\s\S]*?'同人'[\s\S]*?'CG'[\s\S]*?'本本'[\s\S]*?'漫画'/);
assert.match(read('niacg'), /defaultFeed: 'cos'/);
assert.match(read('hjw01'), /type: 'article'/);
assert.match(read('hjw01'), /category: 'feed'/);
assert.match(read('hjw01'), /const FEEDS = \[[\s\S]*?'海角首页'[\s\S]*?'海角热门'[\s\S]*?'今日更新'[\s\S]*?'海角原创'[\s\S]*?'海角乱伦'[\s\S]*?'热门吃瓜'[\s\S]*?'网黄精品'[\s\S]*?'AI短剧'[\s\S]*?'绿帽淫妻'/);
assert.match(read('hjw01'), /blocks\.push\(\{type: 'text', text:/);
assert.match(read('sttjg'), /const FEEDS = \[[\s\S]*?'网站首页'[\s\S]*?'国产视频'[\s\S]*?'尤爱视频'[\s\S]*?'女神视频'[\s\S]*?'红颜视频'[\s\S]*?'尤物视频'/);
assert.match(read('18j'), /media: \{mode: 'browser'/);
assert.match(read('xchina'), /media: \{mode: 'browser'/);
assert.match(read('wxts'), /media: \{mode: 'browser'/);
assert.match(read('hdys'), /media: \{mode: 'browser'/);
assert.match(read('pigav'), /media: \{mode: 'browser'/);
assert.match(read('sttjg'), /media: \{mode: 'browser'/);
assert.match(read('avbebe'), /const BASE = 'https:\/\/avbebe\.org'/);
assert.match(read('avbebe'), /headers: \{Referer: BASE\}/);
assert.match(read('asmrone'), /voiceLanguageStatus:/);
assert.match(read('asmrone'), /voiceMediaForm:/);

console.log('PASS 13 个站点的索引、名称、软件域、版本、类型、分类和关键修复点');
