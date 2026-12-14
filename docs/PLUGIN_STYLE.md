# 站点插件编写规范

本仓库采用**一个站点一个自包含脚本、索引直接指向脚本、站点规则与发布校验分离**的组织方式。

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

多域名站点统一使用下面的线路语义：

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

## 重构基线（2026-12-13）

当前 8 个站点已统一为“单文件自包含 + 稳定主域 + 会话媒体”和“mirror 设置 + 上次成功线路”。新增站点直接照这一节做，不再沿用旧站点的临时规则。

### 1. 线路：统一使用 `settings.key = 'mirror'`

- 只有真正可互换的页面镜像才进入 `domains` 与 `mirror`；`www`、裸域别名、图片 CDN 不包装成线路。
- `auto` 顺序固定为“上次成功 → 默认 → 其余”；成功后写 `store.lastMirror`；固定线路只走选中项，不偷偷回退。
- 只有 DNS、连接、超时、5xx 才换线；验证页、404、解析失败立即抛出，避免把 Cloudflare 页面当内容。
- 页面、搜索、详情、播放必须走同一条线路；`settings` 变化时清空线路缓存。

### 2. 媒体：视频一律 `native` + `session`

- 视频源统一声明 `media: {mode: 'native', scope: 'session', origin: '<稳定主域>'}`。
- 不声明固定 CDN `domains`。HLS 的 CDN 会换域名，固定名单会让“媒体浏览器离开站点声明地址”或“HLS 不支持”复发。
- `videos()` 必须显式返回 `format`：
  - `.m3u8`、`m3u8.php`、`/hls/` → `hls`；
  - `.mp4` → `mp4`。
  不能只靠扩展名判断，`m3u8.php?s=...` 是常见形态。
- 不要用 `mode: 'browser'` 播 HLS；WebView 对 HLS 编码支持不完整，正是“HLS 使用了不支持的媒体格式”的根因。
- 网页播放器只作为 `webVideo()` 回退；直链/ HLS 能取到时优先 `videos()`。
- 点播清单里带 `#EXT-X-DISCONTINUITY` 时，播放器同样判为“HLS 使用了不支持的媒体格式”。插件侧拉取清单、把分片换成绝对地址，再通过 `hls: {manifest, keys}` 内联返回；不要指望播放端自己兼容。
- 只删 `#EXT-X-DISCONTINUITY`、保留被它隔开的分段是不行的：站点通常在那一段插的是别的片源（贴片广告），分辨率/采样率不同、PTS 还会回跳，播放到该处就报“媒体播放失败”。正确做法是按不连续标记切块，用分片路径前两段（如 `20261212/V8s75s0I`）作签名，与正片不同源的块整块丢弃，只把正片交给播放器；广告块里的 `#EXT-X-ENDLIST` 要保留，`VERSION`/`TARGETDURATION` 等全局标签也要保住。
- 分片、密钥落在非 443 端口（如 `:65`）时，播放端一律拒绝。先试同路径 443 镜像：把 `https://host:65/a/b.ts` 换成清单同域名的 `https://cdn/a/b.ts`，实测能取到再改写；密钥同样镜像后随 `hls.keys` 交给播放器。
- 播放框只放视频：不要用 `webVideo()` 兜底，网页会直接铺满播放区域。
- 插件侧抓清单先不带 `Referer`：浏览器传输不允许自定义 Referer，带上会被直接拒绝；失败后再带 `Referer` 重试。抓不到清单时用 `this.log({code:'PARSE', reason:'hls_manifest_unavailable'})` 留痕。

### 3. 播放器 JSON：括号计数，不用惰性正则

MacCMS 的 `player_aaaa`、`MacPlayerConfig` 经常嵌套 `vod_data`。`/\{[\s\S]*?\}/` 会在第一个 `}` 截断，导致“播放页没有可读取的播放器配置”。

统一用 `objectAfter(html, 'player_aaaa')`：

- 找到键名后从第一个 `{` 开始做括号计数，跳过字符串内的 `{}` 与转义；
- `var player_aaaa` 与裸 `player_aaaa` 都要支持；
- 解析失败再尝试 `MacPlayerConfig` / `const source`，不要直接抛 `UNSUPPORTED`。

### 4. 分类：只复刻原站，不用引擎默认枚举

- `feeds` 必须来自原站顶栏、侧栏或导航，标签用原站文字；不要照搬 PeerTube 的“音乐/车辆/体育/科技”等默认分类。
- 分类 path 必须能在原站真实点开；不确定时先抓真实页面，不能凭引擎猜。
- 一个站点可以混合媒体类型：列表逐项写 `mediaKind: 'video' | 'comic' | 'novel'`，`type` 只表示站点主类型；`videos()`、`chapter()`、`textChapter()` 按内容类型分流。

### 5. 图片：第三方 CDN 与加密图

- 封面主机变化是常态，不要按图片主机名过滤封面；`cover` 取不到时返回空串，不丢作品。
- 图片域需要浏览器能力时才声明 `imageNetwork: {mode: 'browser', origin, domains}`；它只影响图片，不扩大站点 Cookie 权限。
- 加密图声明 `imageDecrypt`，AES-CBC key/iv 用 UTF-8；框架在格式检查前解密。
- 图片 CDN 与视频 CDN 分开声明；不要用 `media.domains` 代替图片域。

### 6. 新站点交付检查单

1. 只新增 `sources/<key>.js`，`key` 与文件名一致；不改播放器/界面。
2. 清单里的 `name` 用原站正式名；`appDomain` 用软件域，不把站点分类写进去。
3. 抓真实列表、详情、播放页各一份夹具；分类逐项对照原站导航。
4. 用 `objectAfter` 解析播放器；确认 `m3u8.php` 能识别为 `hls`。
5. 跑 `npm run index`、`npm test`；再跑官方 runner 的 `loadSource` 与 `videos()`。
6. 网络受限时在 `AUDIT.md` 记录真实状态，不能把云主机 503 当成插件解析失败。

### 7. 本轮真实问题对应的防回归点

| 现象 | 根因 | 防回归 |
| --- | --- | --- |
| HLS 使用了不支持的媒体格式 | 用 browser 播 HLS，或 `format` 缺失 | `media native + session`；`m3u8.php` 显式 `hls` |
| `Video player had error y10: Source error` | 清单端点没有扩展名（如 `playback-playlist?ticket=`），`format` 漏声明后按直连打开 | 播放地址一律判定：清单端点显式 `format: 'hls'` |
| 媒体请求包含不允许的请求头 | `videos()` 的 `headers` 里带了 `User-Agent` | 播放头只放 `Referer`（必要时 `Origin`/`Accept`），其余会被框架拒绝 |
| 媒体数据无效 | 播放器 JSON 被惰性正则截断 | `objectAfter()` 括号计数 |
| 媒体浏览器离开声明地址 | `media.domains` 固定了会换的 CDN | 删除固定 `domains`，逐跳 `session` |
| 网络连接失败 | 镜像选择/Cloudflare/线路不可达 | `mirror` 设置 + 网络错误才换线 + 验证页检测 |
| 封面不显示 | 第三方图片 CDN 未授权，或加密图未解密 | `imageNetwork` / `imageDecrypt` |
| 分类错位、视频识别成图片 | 照搬引擎默认分类，未按原站导航 | `feeds` 只来自原站；逐项 `mediaKind` |

## 站点重建矩阵（2026-12-13）

统一模式不等于所有站点都套同一份 DOM 模板；按站点类型选择实现，但每个文件都保持单文件自包含、媒体权限和线路/设置语义。

| 站点 | 采用方式 | 站点类型 | 线路/媒体 |
| --- | --- | --- | --- |
| 夜社 | MacCMS + `mirror-core` | 视频/图文/小说混合 | 5 域名，`auto`/固定线路 |
| ASMR.ONE | API adapter | 音声 | API 域名设置，原生会话 |
| AVBEBE | WordPress + mirror | 视频 | 2 域名，`auto`/固定线路 |
| 樱花动漫 | Next.js API adapter | 视频 | 单主域，原生会话 |
| 第一动漫 | MacCMS + `mirror-core` | 视频/图文 | 3 域名，`auto`/固定线路 |
| 18J.TV | MacCMS + mirror | 视频 | 2 域名，`auto`/固定线路 |
| 无限臀山 | MacCMS + session media | 视频 | 单主域，第三方 CDN 会话授权 |

`test/rebuild.test.mjs` 会逐项检查：IIFE 自包含、`Park.register`、无外部模块、`feeds`/`defaultFeed`、`media native + session`、多域名 `mirror`、类型对应播放入口；新增站点也必须先过这张矩阵。
- 内联清单在 Flutter ≤0.15.6 的点播路径会被 `__park_refresh` 绕过，见 `docs/CLIENT_COMPAT.md`；不要为绕这个缺陷改站点脚本。
