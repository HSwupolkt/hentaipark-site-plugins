# 站点插件合集

一个根索引包含全部站点，每个站点使用各自的脚本。导入根索引后，会同时看到全部站点，也可以单独导入某个站点的脚本。

## 导入

```text
https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/index.json
```

## 站点与脚本

> 站点名统一使用原站写法：`ASMR.ONE`（不是 `ASMR`）、`18J.TV`（不是 `18J。电视`）。`appDomain` 是应用内的域，不是站点分类。


| 站点 | 软件内所属域 | 脚本 |
| --- | --- | --- |
| 夜社 | 成人视频 | `https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sites/yeshe/plugin.js` |
| ASMR.ONE | 音声 | `https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sites/asmrone/plugin.js` |
| AVBEBE | JAV | `https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sites/avbebe/plugin.js` |
| 樱花动漫 | 里番 | `https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sites/yhdm/plugin.js` |
| 第一动漫 | 里番 | `https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sites/1anime/plugin.js` |
| NiACG | 三次元美图 | `https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sites/niacg/plugin.js` |
| XChina | 成人视频 | `https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sites/xchina/plugin.js` |
| 18J.TV | 成人视频 | `https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sites/18j/plugin.js` |
| 海角网 | 吃瓜 | `https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sites/hjw01/plugin.js` |
| 无限臀山 | 成人视频 | `https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sites/wxts/plugin.js` |
| 花都影视 | 成人视频 | `https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sites/hdys/plugin.js` |
| PigAV | 成人视频 | `https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sites/pigav/plugin.js` |
| 爱妃视频 | 成人视频 | `https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sites/sttjg/plugin.js` |


## 目录结构

```text
.
├── index.json          # 聚合索引，包含全部站点
└── sites/
    ├── yeshe/plugin.js
    ├── asmrone/plugin.js
    ├── avbebe/plugin.js
    ├── yhdm/plugin.js
    ├── 1anime/plugin.js
    ├── niacg/plugin.js
    ├── xchina/plugin.js
    ├── 18j/plugin.js
    ├── hjw01/plugin.js
    ├── wxts/plugin.js
    ├── hdys/plugin.js
    ├── pigav/plugin.js
    └── sttjg/plugin.js
```

`index.json` 中每个 source 的 `file` 都指向对应站点的独立 `plugin.js`，`appDomain` 标注该站点在应用内所属的域；更新某个站点时只改该脚本、`sha256`、`appDomain` 和版本号。

## 网络说明

GitHub Raw 在国内网络可能不稳定。如果导入失败，可以改用对应站点原来发布的 CDN 地址，或把本仓库同步到自己的静态托管。
