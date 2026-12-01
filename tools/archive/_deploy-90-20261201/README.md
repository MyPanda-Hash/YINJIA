# 部署 #90 线上验收（2026-12-01 16:5x）

对象：生产 `http://36.140.66.163:8090`，部署 `c50a952c9`（生产过程菜单隐藏 7 项）。

## 本次实测值

| 项 | 值 |
|---|---|
| 前端入口 | `./assets/index-CRVuDZvI.js`（GET 200，284,964 B） |
| `/api/build` | `indexChunk=assets/index-CRVuDZvI.js` / `staticBuiltAt=2026-12-01 16:47:41` |
| 左栏「生产过程」 | 4 项 = 工序报工单 / 报工记录 / 完工明细 / 混料记录 |
| 隐藏面板码 | `PROD_ABN` `DAY_REPORT` `FEED_CONFIRM` `MIX_RECORD` `GRAN_RECORD` `WH_RECORD` `PACK_CONFIRM` 在入口 chunk 中均 0 次 |
| 保留项 | `woMixingList` 在入口 chunk 中 1 次 |

## 复跑

```bash
ego-browser nodejs < tools/archive/_deploy-90-20261201/round-01.mjs
```

脚本只读：登录 admin 后悬停「生产过程」分组，打印浮层条目与页面 `script[src]`，并截图 `round-01.png`。

## 补充结论

生产库 `yj_menu_node` 对 7 个隐藏节点各有 1 行覆盖记录（`hidden=false, isNew=false`）。
合并口径 `business/menuOverrides.js` 对「基线已移除且 `isNew !== true`」的节点一律跳过，
因此这些历史覆盖行不会复活菜单（`round-01` 的 4 项实测即为证据）。
