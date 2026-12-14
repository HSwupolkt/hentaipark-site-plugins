# 客户端兼容性：内联 HLS 清单

## 结论

插件通过 `hls: {manifest, keys}` 下发的内联清单，在 **Flutter 0.15.6+87 及更早**的点播播放路径上不会生效，客户端会退回去拉远端原始清单。

因此，凡是远端清单带 `#EXT-X-DISCONTINUITY` 的站点（例如 18J.TV、无限臀山），在这些版本上必然报「HLS 使用了不支持的媒体格式」，插件侧无法规避。

## 原因

1. `lib/video/hls_playback.dart` 的 `open()`：

   ```dart
   final playlistUrl = live || transport is LocalHlsMedia
       ? url
       : _freshPlaylistUrl(url);   // 追加 &__park_refresh=N
   final list = await _mediaPlaylist(playlistUrl);
   ```

2. `lib/video/prepared_hls_media.dart` 用**精确 URL** 作为内联数据的键：

   ```dart
   _data[url] = bytes;                 // 构造时用插件给的原始 URL
   if (_data[url] case final bytes?)   // 取用时却是带 __park_refresh 的 URL
   ```

   两者永远不相等，命中失败 → 走 `RetryingMedia` → `NativeMedia` → 直接请求 CDN。

3. `HlsPlaylist.parse(..., live: false)` 对点播清单里的 `#EXT-X-DISCONTINUITY`、
   `#EXT-X-STREAM-INF`、`#EXT-X-MAP`、带 `URI=` 的扩展标签一律抛
   `SourceError('UNSUPPORTED', 'HLS 使用了不支持的媒体格式')`。

0.16.x 的 Rust 内核（`native/park-media/src/hls/fetch.rs`）改为 `p.url == url` 精确匹配后
再决定是否追加刷新参数，问题已消失。

## 处理方式

- 客户端升级到 0.16.x：无需改插件。
- 继续用 0.15.6：给 `PreparedHlsMedia.fetch` 增加 `__park_refresh` 归一化（见
  `hentaipark-0.15.6-inline-hls.patch`），命中内联清单时剥掉该参数再查表。
- 两者都不做：只能改用重写清单的代理，插件本身没有可用通道。

## 插件侧原则

- 仍然照常下发内联清单：它是新版本客户端的正确姿势，且能顺带解决非 443 密钥与分片。
- 抓不到清单时退回纯 URL，并记录 `hls_manifest_unavailable`，便于区分「插件没抓到」与
  「客户端没用上」。