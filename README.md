# 站点插件合集

站点的及时更新、能否正常使用无法保证。

## 聚合索引

```text
https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/index.json
```

## 站点与脚本


| 站点 | 所属域 |
| --- | --- |
| 夜社 | 成人视频 |
| ASMR.ONE | 音声 |
| AVBEBE | JAV |
| 樱花动漫 | 里番 |
| 第一动漫 | 里番 |
| NiACG | 三次元美图 |
| XChina | 成人视频 |
| 18J.TV | 成人视频 |
| 海角网 | 吃瓜 |
| 无限臀山 | 成人视频 |
| 花都影视 | 成人视频 |
| PigAV | 成人视频 |
| 爱妃视频 | 成人视频 |


## 独立脚本

每个站点单独一段，代码块右侧的复制按钮与上面的聚合索引一致。

<a name="script-yeshe"></a>
### 夜社
所属域：成人视频

```text
https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sites/yeshe/plugin.js
```

<a name="script-asmrone"></a>
### ASMR.ONE
所属域：音声

```text
https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sites/asmrone/plugin.js
```

<a name="script-avbebe"></a>
### AVBEBE
所属域：JAV

```text
https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sites/avbebe/plugin.js
```

<a name="script-yhdm"></a>
### 樱花动漫
所属域：里番

```text
https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sites/yhdm/plugin.js
```

<a name="script-1anime"></a>
### 第一动漫
所属域：里番

```text
https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sites/1anime/plugin.js
```

<a name="script-niacg"></a>
### NiACG
所属域：三次元美图

```text
https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sites/niacg/plugin.js
```

<a name="script-xchina"></a>
### XChina
所属域：成人视频

```text
https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sites/xchina/plugin.js
```

<a name="script-18j"></a>
### 18J.TV
所属域：成人视频

```text
https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sites/18j/plugin.js
```

<a name="script-hjw01"></a>
### 海角网
所属域：吃瓜

```text
https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sites/hjw01/plugin.js
```

<a name="script-wxts"></a>
### 无限臀山
所属域：成人视频

```text
https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sites/wxts/plugin.js
```

<a name="script-hdys"></a>
### 花都影视
所属域：成人视频

```text
https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sites/hdys/plugin.js
```

<a name="script-pigav"></a>
### PigAV
所属域：成人视频

```text
https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sites/pigav/plugin.js
```

<a name="script-sttjg"></a>
### 爱妃视频
所属域：成人视频

```text
https://raw.githubusercontent.com/HSwupolkt/hentaipark-site-plugins/refs/heads/main/sites/sttjg/plugin.js
```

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

## 网络说明

GitHub Raw 在国内网络可能不稳定。如果导入失败，可以改用对应站点原来发布的 CDN 地址，或把本仓库同步到自己的静态托管。
