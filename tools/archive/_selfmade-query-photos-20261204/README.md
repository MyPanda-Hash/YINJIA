# 取证:制程记录查询补「正面照片 / 反面照片」(2026-12-04)

用户报障:「这个拍照我手机已经拍了,为什么数据这里看不到」。

结论:**照片一张没丢**,是查询页原先没画这两列。详见
[`docs/development/制程记录查询-正面反面照片-20261204.md`](../../../docs/development/制程记录查询-正面反面照片-20261204.md)。

## 1. 数据取证(只读 SQL,连 36.140.66.163)

在 `deploy/` 目录下跑(脚本按相对路径读 `winrm/config.json` 的口令):

```powershell
cd D:\YINJIA-main\deploy
node ..\tools\archive\_selfmade-query-photos-20261204\_q-selfmade-261204f.mjs
```

| 脚本 | 查什么 |
|---|---|
| `_q-selfmade-261204.mjs` | 两账套:头表按主批次/日期、明细行照片长度 |
| `_q-selfmade-261204b.mjs` | 明细表/附件表列结构 + 自制面板字段清单 |
| `_q-selfmade-261204c.mjs` | 含「配料表/流程卡/主批次」的面板是哪一个(`RD_SELFMADE`) |
| `_q-selfmade-261204d.mjs` | 附件行原值(8 行,锚点 `正面照片-<行id>`/`反面照片-<行id>`) |
| `_q-selfmade-261204e.mjs` | 早期版本(括号数写错,SQL 报 Incorrect syntax near ')')—— 保留作对照 |
| `_q-selfmade-261204f.mjs` | **新口径复跑**:4 行 × 正/反各 1 个附件 = 候选池 8 个 |

关键输出(2026-12-04):

```text
---- rows OK (4) ----
---- files OK (8) ----
261204-1 | 流程卡=0 | 配料表=0 | 正面=yj_photo_1796372938585.jpg | 反面=yj_photo_1796372942529.jpg
...
候选池 8 个附件;单据 ZL-2026-12-0002
```

事实底表(`HSDZ_MES_TEST`):单据 `ZL-2026-12-0002`,明细 id 59~62,`yj_attachment` 8 行
(`image/jpeg`,16:28:58~16:29:22);`HSDZ_MES`(正式账套)同批次 0 行 —— 手机当时连的是测试库。

## 2. 界面取证(ego,线上 8090 · 登录工厂 = 测试库)

`ego/round-11.mjs`:切测试库登录 → `#/rd/selfmadeQuery` → 批次起止 261204 → 查询。

- 表头出现 **正面照片 / 反面照片** 两列(排在 配料表 之后);
- 4 行里每行两格各一个文件 chip(`yj_photo_*.jpg`),`rowCount: 4`;
- 截图 `ego/round-11-query-photos.png`。

`ego/round-12.mjs`:点第一行「正面照片」的 chip。

- 打开新标签页(blob:)显示原图 —— 与 流程卡/配料表 走同一个 `FileAttachCell → openAttachmentPreview`
  (`image/*` 走 blob 直开),截图 `ego/round-12-preview.png`。

## 3. 本次部署的一次失败(与代码无关)

`deploy-f109392d4-fail.log`:第一次部署在 `[2] 构建` 阶段 `FRONTEND-BUILD-FAIL` ——
服务器解压出的源码树只有 `frontend/{node_modules, package-lock.json}` 两个条目、`package.json` 缺失
(探针 `_probe_src_tree.py` / `_probe_src_tree2.py`,C 盘 80.5 GB 空闲,排除磁盘)。**同 ref 重跑一次即成功**
(`deploy-f109392d4-retry.log`)。
