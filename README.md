# 站点插件合集

一个索引包含全部站点，每个站点使用各自的脚本。导入根索引后，会同时看到五个站点。

## 导入

```text
https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/index.json
```

## 站点与脚本

| 站点 | 脚本 |
| --- | --- |
| 夜社 | `https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sites/yeshe/plugin.js` |
| ASMR.ONE | `https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sites/asmrone/plugin.js` |
| AVBEBE | `https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sites/avbebe/plugin.js` |
| 樱花动漫 | `https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sites/yhdm/plugin.js` |
| 第一动漫 | `https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sites/1anime/plugin.js` |

## 目录结构

```text
.
├── index.json          # 聚合索引，包含全部五个站点
└── sites/
    ├── yeshe/
    │   └── plugin.js
    ├── asmrone/
    │   └── plugin.js
    ├── avbebe/
    │   └── plugin.js
    ├── yhdm/
    │   └── plugin.js
    └── 1anime/
        └── plugin.js
```

`index.json` 中每个 source 的 `file` 都指向对应站点的独立 `plugin.js`；更新某个站点时只改该脚本、`sha256` 和版本号。

## 网络说明

GitHub Raw 在国内网络可能不稳定。如果导入失败，可以改用对应站点原来发布的 CDN 地址，或把本仓库同步到自己的静态托管。
