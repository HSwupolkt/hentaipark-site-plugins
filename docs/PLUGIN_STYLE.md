# 站点插件编写规范

本仓库按 单文件插件实现 与
站点源实现 的公开做法组织：
**一个站点一个自包含脚本，索引直接指向脚本，站点规则与发布校验分离。**

## 目录与索引

```text
sources/<key>.js       一个站点一个文件，Park.register({...}) 自包含
index.json             App 入口；file 固定是 sources/<key>.js
engines.json           只记录真正重复的引擎模板
tools/                 索引生成、模板同步、真实审计
test/                  离线回归、布局与发布校验
```

- 不再使用 `sites/<key>/plugin.js` 目录副本；`key` 必须等于文件名。
- `index.json` 由 `node tools/build-index.mjs` 生成，沿用仓库展示顺序（新增站点按 `key` 追加）；`--check` 校验版本、SHA-256、类型、分类和文件存在。
- 新增站点只加一个 `sources/<key>.js`，不要把同一份代码复制到多处。

## 脚本骨架

```js
(function () {
  'use strict';

  const SITE = 'https://example.com';
  const UA = '...';

  // 站点私有解析、URL 校验、错误转换

  Park.register({
    key: 'example',
    name: '示例站',
    version: '0.1.0',
    minAppVersion: '0.13.3',
    apiVersion: 2,
    type: 'video',
    category: 'adult',
    language: 'zh',
    homepage: SITE,
    description: '...',
    domains: ['example.com'],
    // ...
  });
})();
```

- 插件只写站点规则：列表、详情、播放/章节、搜索；不改界面、不改播放器。
- 所有网络地址先校验协议、主机与端口，不接受 `javascript:`、`data:` 或站外跳转。
- 站点返回的 HTML/JSON 先判断空页、验证页、登录页，再解析；错误用 `Park.error(code, message)`。
- 列表 ID 必须能从稳定 URL 还原；不要依赖页面上的临时下标。

## 清单字段

| 字段 | 约定 |
| --- | --- |
| `key` | 与文件名一致，`[A-Za-z0-9_-]` |
| `version` | 三段数字；任何改动都 patch +1 |
| `minAppVersion` | 以实际使用到的 API 为准，不虚标 |
| `type` / `category` | 使用官方白名单，不把“站点分类”塞进 `category` |
| `domains` | 只写真正可互换的站点域；`www` 不单独当线路 |
| `linkPatterns` / `idPattern` | 能从站内链接稳定取 ID |
| `network` | 普通站点 `native`；需要 WebView 的用对应模式，不混用 |
| `media.origin` | 固定稳定主域；镜像/CDN 用 `scope: 'session'` 逐跳授权 |
| `settings` | 只有用户真正需要选择时才加；镜像自动处理的不暴露 |

`i18n` 不是必填项：只在文案已核对、能保证不误导时添加；没有可靠翻译时保留中文，不塞机翻占位。

## 多域名线路

与  的 `mumu` 相同的语义：

```js
const domains = ['a.example', 'b.example'];
const defaultDomain = domains[0];
const originFor = domain => 'https://' + domain;

function routed(load) {
  return async function (...args) {
    const selected = this.config.mirror;
    const automatic = selected === 'auto';
    const saved = this.store.get('lastMirror');
    const preferred = domains.includes(saved) ? saved : defaultDomain;
    const candidates = automatic
      ? [preferred, ...domains.filter(domain => domain !== preferred)]
      : [selected];
    for (const [index, domain] of candidates.entries()) {
      try {
        return await load.call(this, originFor(domain), ...args);
      } catch (error) {
        if (index === candidates.length - 1 || !canSwitch(error)) throw error;
      }
    }
  };
}
```

- `auto`：上次成功线路 → 默认线路 → 其余线路；成功后写 `store.lastMirror`。
- 固定线路：只走选中域名，不偷偷回退。
- 只在 DNS、连接、超时、HTTP 502/503/504 等网络错误上换线；验证页、404、解析失败不换线。
- 页面、搜索、详情、章节/播放必须走同一条线路，避免跨站拼接。
- 设置变化后清空线路缓存。

## 测试与发布

每个站点至少覆盖：

1. 清单：`key`、版本、类型、分类、域名、`linkPatterns`。
2. 列表：正常页、空页、验证页。
3. 详情：标题、封面、分类、章节/剧集。
4. 播放：直链/HLS/iframe 的取舍与 Referer。
5. 搜索：关键词编码、空结果、分页游标。
6. 回归：站点改版时曾经踩过的坑。

提交前：

```bash
npm run index
npm run index:check
npm test
PARK_APP=/path/to/HentaiPark npm run audit
```

离线测试通过不等于站点可访问；发布前以真实审计为准。站点长期挂掉就撤条目，不保留死链。
