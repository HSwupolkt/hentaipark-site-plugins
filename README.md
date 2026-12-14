# 站点插件合集

站点的及时更新、能否正常使用无法保证。

## 聚合索引

包含所有站点脚本

```text
https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/index.json
```

旧 `sites/<key>/plugin.js` 直链已迁移，请改用本索引或下表的 `sources/<key>.js` 链接。

## 站点与脚本


<table width="100%">
<thead>
<tr><th width="138">站点</th><th width="138">所属域</th><th>脚本</th></tr>
</thead>
<tbody>
<tr>
<td width="138" nowrap><strong>夜社</strong></td>
<td width="138" nowrap>成人视频</td>
<td><a href="https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sources/yeshe.js"><code>sources/yeshe.js</code></a></td>
</tr>
<tr>
<td width="138" nowrap><strong>ASMR.ONE</strong></td>
<td width="138" nowrap>音声</td>
<td><a href="https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sources/asmrone.js"><code>sources/asmrone.js</code></a></td>
</tr>
<tr>
<td width="138" nowrap><strong>AVBEBE</strong></td>
<td width="138" nowrap>JAV</td>
<td><a href="https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sources/avbebe.js"><code>sources/avbebe.js</code></a></td>
</tr>
<tr>
<td width="138" nowrap><strong>樱花动漫</strong></td>
<td width="138" nowrap>里番</td>
<td><a href="https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sources/yhdm.js"><code>sources/yhdm.js</code></a></td>
</tr>
<tr>
<td width="138" nowrap><strong>第一动漫</strong></td>
<td width="138" nowrap>里番</td>
<td><a href="https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sources/1anime.js"><code>sources/1anime.js</code></a></td>
</tr>
<tr>
<td width="138" nowrap><strong>18J.TV</strong></td>
<td width="138" nowrap>成人视频</td>
<td><a href="https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sources/18j.js"><code>sources/18j.js</code></a></td>
</tr>
<tr>
<td width="138" nowrap><strong>海角网</strong></td>
<td width="138" nowrap>吃瓜</td>
<td><a href="https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sources/hjw01.js"><code>sources/hjw01.js</code></a></td>
</tr>
<tr>
<td width="138" nowrap><strong>无限臀山</strong></td>
<td width="138" nowrap>成人视频</td>
<td><a href="https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sources/wxts.js"><code>sources/wxts.js</code></a></td>
</tr>
</tbody>
</table>

## 单站直链

可直接复制以下地址，在软件中选择“添加站点”后粘贴：

```text
https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sources/yeshe.js
https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sources/asmrone.js
https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sources/avbebe.js
https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sources/yhdm.js
https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sources/1anime.js
https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sources/18j.js
https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sources/hjw01.js
https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sources/wxts.js
```

## 目录结构

```text
.
├── index.json          # 聚合索引，包含全部站点
├── AUDIT.md            # 最近一次真实审计快照
├── engines.json        # 同引擎模板映射（仅记录真正重复的引擎）
├── docs/               # 站点插件编写规范
├── sources/            # 一个站点一个脚本，索引直接指向这里
│   ├── yeshe.js
│   ├── asmrone.js
│   ├── avbebe.js
│   ├── yhdm.js
│   ├── 1anime.js
│   ├── 18j.js
│   ├── hjw01.js
│   └── wxts.js
├── templates/maccms/   # MacCMS 共用线路模板
├── tools/              # 索引生成、线路同步、真实审计
└── test/               # 离线回归、布局与发布校验
```

## 编写模式

新增或重写站点前先读 [`docs/PLUGIN_STYLE.md`](docs/PLUGIN_STYLE.md)：一个站点一个 `sources/<key>.js`，清单自包含，索引直接指向脚本；多域名线路按  的 `routed()` 语义处理；视频媒体统一 `native + session`，不绑定会更换的 CDN 域名；改完必须重建索引并跑离线测试与真实审计。

## 线路设置

只有真正可互换的页面镜像才提供“访问线路”设置：

- 夜社：`auto` 或 5 个镜像；
- 第一动漫：`auto` 或 3 个镜像；
- AVBEBE：`auto` 或 2 个镜像；
- 18J.TV：`auto` 或 2 个镜像；
- 海角网：`auto` 或 7 个镜像；

`auto` 的尝试顺序是“上次成功线路 → 默认线路 → 其余线路”，只有 DNS、连接、超时等网络错误才换线；固定线路只走所选域名，不自动切换。`www`、裸域、图片 CDN 这类别名不会被包装成线路设置。

## 维护与校验

```bash
npm ci
npm run index          # 从脚本清单重建 index.json
npm run index:check    # 只校验版本、SHA-256、类型、分类和排序
npm test               # 离线回归 + 索引 + 模板 + 线路测试
```

修改 MacCMS 共用线路时，先改 `templates/maccms/mirror.js`，再运行：

```bash
npm run sync:maccms
npm run sync:maccms:check
```

真实站点审计需要本机有官方 HentaiPark 源码的 `tools/source-runner`：

```bash
PARK_APP=/path/to/HentaiPark npm run audit
PARK_APP=/path/to/HentaiPark node tools/audit.mjs --only=yeshe,1anime --allow-fail
```

审计会真实走“列表 → 封面 → 详情 → 播放/章节 → 搜索”，结果写入 `audit/latest.json`；最近一次结果见 [`AUDIT.md`](AUDIT.md)。离线测试通过不等于站点当前可访问，发布前仍应以真实审计结果为准。

## 网络说明

GitHub Raw 在国内网络可能不稳定。如果导入失败，可以改用对应站点原来发布的 CDN 地址，或把本仓库同步到自己的静态托管。
