# 真实站点审计快照

审计脚本：`tools/audit.mjs`，真实执行“列表 → 封面 → 详情 → 播放/章节 → 搜索”，使用官方 `source-runner` 运行插件。

最近一次全量本机运行：2026-12-13（UTC），结果 `3 / 13`。

迁移到 `sources/<key>.js` 单文件布局后，抽检 `yeshe`、`1anime`、`avbebe`：首次因网络波动 `1 / 3`，重试后 `3 / 3` 通过。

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
PARK_APP=/path/to/HentaiPark node tools/audit.mjs --only=yeshe,1anime --allow-fail
```

离线测试通过只代表结构、索引和解析回归通过，不能替代真实审计。
