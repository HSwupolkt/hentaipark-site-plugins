// 从 sources/<key>.js 生成发布索引；--check 只校验不写入。
// 约定与 单文件插件实现 一致：一个站点一个自包含脚本，索引直接指向脚本。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {readManifest, validateManifest} from './manifest.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const SOURCES = path.join(ROOT, 'sources');
const INDEX = path.join(ROOT, 'index.json');
const OWNER_REPO = process.env.GITHUB_REPOSITORY || 'HSwupolkt/hentaipark-site-plugins';
const BRANCH = process.env.INDEX_BRANCH || 'main';
const CHECK = process.argv.includes('--check');

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return fallback; }
}

function sourceFiles() {
  return fs.readdirSync(SOURCES, {withFileTypes: true})
    .filter(entry => entry.isFile() && entry.name.endsWith('.js') && !entry.name.startsWith('_'))
    .map(entry => entry.name)
    .sort((a, b) => a.localeCompare(b));
}

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

const previous = readJson(INDEX, {sources: []});
const previousByKey = new Map((previous.sources || []).map(source => [source.key, source]));
const previousOrder = (previous.sources || []).map(source => source.key);
const files = sourceFiles();
const keys = files.map(file => path.basename(file, '.js'));

// 保持既有展示顺序；新增站点按 key 追加，避免每次构建无意义抖动。
const order = previousOrder.filter(key => keys.includes(key));
for (const key of keys) if (!order.includes(key)) order.push(key);

const sources = order.map(key => {
  const file = key + '.js';
  const absolute = path.join(SOURCES, file);
  const relative = path.relative(ROOT, absolute).split(path.sep).join('/');
  const def = validateManifest(readManifest(absolute), relative, key);
  const previousSource = previousByKey.get(key) || {};
  return {
    key,
    name: def.name.trim(),
    version: def.version,
    minAppVersion: def.minAppVersion,
    type: def.type,
    category: def.category,
    description: String(def.description || '').trim(),
    file: relative,
    sha256: sha256(absolute),
    apiVersion: 2,
    url: `https://raw.githubusercontent.com/${OWNER_REPO}/refs/heads/${BRANCH}/${relative}`,
    appDomain: previousSource.appDomain || '',
  };
});

const missingDomains = sources.filter(source => !source.appDomain).map(source => source.key);
if (missingDomains.length) {
  throw new Error('以下站点缺少 appDomain，请先在 index.json 中保留展示域：' + missingDomains.join(', '));
}

const next = {
  name: previous.name || '站点插件合集',
  apiVersion: 2,
  sources,
};
const text = JSON.stringify(next, null, 2) + '\n';

if (CHECK) {
  const current = fs.readFileSync(INDEX, 'utf8');
  if (current !== text) {
    console.error('index.json 与站点脚本不一致。运行 npm run index 重新生成。');
    const a = JSON.stringify(previous, null, 2).split('\n');
    const b = JSON.stringify(next, null, 2).split('\n');
    const at = a.findIndex((line, index) => line !== b[index]);
    console.error(`首个差异在第 ${at + 1} 行：`);
    console.error('- ' + (a[at] ?? '<缺失>'));
    console.error('+ ' + (b[at] ?? '<缺失>'));
    process.exit(1);
  }
  console.log(`PASS index.json：${sources.length} 个站点，版本与 SHA-256 一致`);
} else {
  fs.writeFileSync(INDEX, text);
  console.log(`写入 index.json：${sources.length} 个站点`);
}
