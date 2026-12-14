# 真实站点审计

最近一次云主机直连核查：2026-12-14（UTC+8）。

## 当前结果

- 列表、封面、详情链路正常：`yeshe`、`avbebe`、`1anime`、`18j`、`hjw01`、`wxts`。
- `wxts` 的旧封面域 `gikygdfzfnasktu.com` 会返回 503，已在插件内按同路径回退到可用图床。
- `avbebe` 列表与详情封面实际在 `avbebe.com/wp-content/uploads/...`，重写到 `.org` 后带 `.org Referer` 会有 4/36 张返回 403；已移除图片 Referer、只保留 UA，实测 36/36 返回 200。
- 夜社封面域 `vods3.ejhx7q0rrrnhamudki.com`、`pic3.yzzyimg.online` 曾出现 503（`upstream connect error`），并可能间歇复现，插件已将这两个域的封面经 `wsrv.nl` 图片代理输出；`p.lzp261211.com` 等可用图床仍保持直链。
- `hjw01` 首页使用 `accept.ilcocphg.cc`，列表 19 条、热门/分类 14–30 条，封面均能解析；封面由 `imageDecrypt` 解密。
- 云主机出口受限或上游不可用：`yhdm`（503）、`asmrone`（503）。这些站点插件仍保留真实解析与线路切换；404/410/403/429/466 不再把原始状态码直接抛给界面，403/466 走站点验证页。

## 说明

离线测试通过只代表插件结构与解析逻辑通过；站点是否可访问取决于当前网络、出口 IP 和上游状态。真实设备上如仍遇到访问限制，请用“去验证”打开站点首页完成验证，或切换网络/线路后重试。
