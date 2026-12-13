# 真实站点审计快照

审计脚本：`tools/audit.mjs`，真实执行“列表 → 封面 → 详情 → 播放/章节 → 搜索”，使用官方 `source-runner` 运行插件。

最近一次全量本机运行：2026-12-13（UTC），结果 `3 / 13`。

通过：

- `1anime`
- `avbebe`
- `yeshe`

未通过：

- `asmrone`：接口返回非 JSON，当前网络同样不可用。
- `wxts`：列表能取到 60 条，封面 CDN 返回 `503 text/plain`。
- `yhdm`：页面请求返回 HTTP 错误。

这次失败集中在云主机出口对相关站点的 `503` 或网络阻断，不能直接判定为插件解析失效；需要换到可访问这些站点的设备或网络重新运行：

```bash
PARK_APP=/path/to/HentaiPark npm run audit
PARK_APP=/path/to/HentaiPark node tools/audit.mjs --only=yeshe,1anime,avbebe --allow-fail
```

## 本轮离线夹具复核

以下站点在本机用真实页面/接口夹具跑通了列表、详情和播放/章节，不再只依赖云主机网络：

- `18j`：真实列表 74 条，详情与 `player_aaaa` 嵌套解析正常，HLS 走原生会话。
- `hjw01`：详情正文、图片块、DPlayer 视频正常；封面走 AES 解密。
- `wxts`：真实播放页解包后取得第三方 CDN HLS 与封面。
- `avbebe`：`data-item` 多来源过滤自签名 CDN 后保留可播放地址。
- `yhdm`：真实列表/详情夹具，封面 `zipnuz.cn` 有浏览器回退。

离线测试通过只代表结构、索引和解析回归通过，不能替代真实审计。
