# 站点插件合集

每个站点使用独立目录、独立索引，链接互不混用。需要哪个站点，就复制对应的索引链接，在 App 的「我的 → 站点 → 添加站点」中导入。

## 夜社

- 索引：`https://raw.githubusercontent.com/HSwupolkt/site-plugins/refs/heads/main/sites/yeshe/index.json`
- 脚本：`https://raw.githubusercontent.com/HSwupolkt/site-plugins/refs/heads/main/sites/yeshe/plugin.js`

## ASMR.ONE

- 索引：`https://raw.githubusercontent.com/HSwupolkt/site-plugins/refs/heads/main/sites/asmrone/index.json`
- 脚本：`https://raw.githubusercontent.com/HSwupolkt/site-plugins/refs/heads/main/sites/asmrone/plugin.js`

## AVBEBE

- 索引：`https://raw.githubusercontent.com/HSwupolkt/site-plugins/refs/heads/main/sites/avbebe/index.json`
- 脚本：`https://raw.githubusercontent.com/HSwupolkt/site-plugins/refs/heads/main/sites/avbebe/plugin.js`

## 樱花动漫

- 索引：`https://raw.githubusercontent.com/HSwupolkt/site-plugins/refs/heads/main/sites/yhdm/index.json`
- 脚本：`https://raw.githubusercontent.com/HSwupolkt/site-plugins/refs/heads/main/sites/yhdm/plugin.js`

## 第一动漫

- 索引：`https://raw.githubusercontent.com/HSwupolkt/site-plugins/refs/heads/main/sites/1anime/index.json`
- 脚本：`https://raw.githubusercontent.com/HSwupolkt/site-plugins/refs/heads/main/sites/1anime/plugin.js`

## 目录结构

```text
.
└── sites/
    ├── yeshe/
    │   ├── index.json
    │   └── plugin.js
    ├── asmrone/
    │   ├── index.json
    │   └── plugin.js
    ├── avbebe/
    │   ├── index.json
    │   └── plugin.js
    ├── yhdm/
    │   ├── index.json
    │   └── plugin.js
    └── 1anime/
        ├── index.json
        └── plugin.js
```

每个 `index.json` 只包含当前站点的单条 source，`file` 固定指向同目录的 `plugin.js`。更新某个站点时，只改该站点的 `plugin.js`、`sha256` 和版本号，不影响其他站点。

## 网络说明

GitHub Raw 在国内网络可能不稳定。如果导入失败，可以改用对应站点原来发布的 CDN 地址，或把本仓库同步到自己的静态托管。
