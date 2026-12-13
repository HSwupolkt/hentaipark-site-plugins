// 将 MacCMS 共用线路核心注入自包含插件；--check 只比较，不写入。
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const TEMPLATE = fs.readFileSync(path.join(ROOT, 'templates/maccms/mirror.js'), 'utf8');
const CHECK = process.argv.includes('--check');

const targets = [
  {
    file: 'sites/yeshe/plugin.js',
    stateKey: 'yeshe:mirror',
    headers: "{'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml'}",
  },
  {
    file: 'sites/1anime/plugin.js',
    stateKey: '1anime:mirror',
    headers: "{'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml'}",
  },
];

function render(target) {
  return TEMPLATE
    .replace('__MIRROR_STATE_KEY__', target.stateKey)
    .replace('__MIRROR_HOSTS__', 'HOSTS')
    .replace('__MIRROR_DEFAULT__', 'HOSTS[0]')
    .replace('__MIRROR_HEADERS__', target.headers);
}

let failed = false;
for (const target of targets) {
  const file = path.join(ROOT, target.file);
  const current = fs.readFileSync(file, 'utf8');
  const block = render(target).trimEnd();
  let next;
  const marked = current.includes('// <mirror-core>');
  if (marked) {
    next = current.replace(/\/\/ <mirror-core>[\s\S]*?\/\/ <\/mirror-core>/, block);
  } else {
    // 只替换线路变量和旧 hostOrder/fetchHtml，保留两者之间的 HTML/ID 辅助函数。
    next = current.replace(/let active = 0;\nconst cache = new Map\(\);/, block);
    next = next.replace(/function hostOrder\(app\)[\s\S]*?\n(?=function feedPath)/, '');
  }
  if (!marked && next === current) {
    console.error(`${target.file}: 没有找到可替换的线路代码块`);
    failed = true;
    continue;
  }
  if (CHECK) {
    if (next !== current) {
      console.error(`${target.file}: 与模板不一致，运行 npm run sync:maccms`);
      failed = true;
    } else {
      console.log(`PASS ${target.file}`);
    }
  } else if (next !== current) {
    fs.writeFileSync(file, next);
    console.log(`写入 ${target.file}`);
  } else {
    console.log(`保持不变 ${target.file}`);
  }
}
if (failed) process.exit(1);
