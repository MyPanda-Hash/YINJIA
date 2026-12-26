# 待检验目录「已审核单号蓝色」截图取证 — 2026-12-26

- `qc-catalog-blue.png`: 待检验目录(外购/来料, `QC_CATALOG`) — 实际正式测试库数据,
  已审核 `检验数据记录单号` 显示蓝色加粗(`rgb(31,95,168)` / `font-weight:600`),
  未审核保持默认色; 一条「检验单号 + 检验数据记录单号」都未审核的正常显示, 一条则两列都蓝。
- `qc-self-catalog-blue.png`: 待检验目录（自制, `QC_SELF_CATALOG`) — 测试库临时造数:
  - `IJ-SHOT-S01` + `ZZJY-SHOT-S01` 都已审核 ⇒ 两列蓝色;
  - `IJ-SHOT-S02` + `ZZJY-SHOT-S02` 均未审核 ⇒ 默认色;
  - `IJ-SHOT-S03` 已审核 + `ZZJY-SHOT-S03` 未审核 ⇒ 仅检验单号蓝色。
- 造数只进 `HSDZ_MES_TEST` (`SetupShotData.java`), 截图后已用 `CleanupShotData.java` 清理:
  `CLEANED detail=6 status=12 insp=6 inspRec=3 selfRec=3`; 正式账套未造数。
- 本地运行: 合并后源码临时编译 `_scratch/classes-all` 启动 `MesApplication` 8090
  (带 `backend/src/main/resources` 最新静态), ego-browser 登录 `YJ_TEST` admin/123456。
- 复跑脚本: `round-01.mjs`(打开登录页) → `round-02.mjs`(登录) →
  `round-03.mjs`(外购目录截图) → `round-04.mjs`(自制目录截图)。
