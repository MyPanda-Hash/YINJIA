# _qc-dept-sign-20261215 — 质量单据「部门会签 签名/年月日」可填

用户报障：**试产材料使用申请单**（`QC_SCP`）红框里的三个部门意见「签名 / 年 月 日」填写不了；
要求排查其他单据是否同病。

## 根因与覆盖范围

- `DocSheet.vue` 的 `dept` 行默认分支（`!config.deptSignBottom`）把「签名：____ 年 月 日」写成了**纯印刷文本**，
  没有任何输入框；只有 `deptSignBottom=true`（`QC_TC_IN`）才走可填分支。
- 配置层 `docSheetConfigs.js` 中以下面板的会签子区也没有 `signKey/dateKey`：
  - `QC_SCP` 试产材料使用申请单（研发部 / 产品开发部 / 品质部）
  - `QC_JJF` 紧急放行申请单（产品开发部性能 / 工艺、品质部）
  - `QC_BHC` 不合格品处理单(制程)（产品开发部性能 / 工艺、销售部）
  - `QC_BHCP` 不合格品处理单(成品)（展开继承 `QC_BHC`，独立头表 `qc_bhc_cp`）
  - `QC_BHZ` 不合格品处理单(自制物料)（研发部 / 产品开发部）
- `QC_TC_IN` 原本就有 `deptSignBottom + 可填签名/日期列`，不受影响；普通「章节行」签名（`section`）
  原本就是可填的，也不在本次改动范围。

## 落地

1. `frontend/src/core/views/DocSheet.vue`
   - 部门会签子区默认分支按 `sub.signKey/sub.dateKey`（回落 `row.signKey/row.dateKey`）渲染可填控件：
     姓名输入框 + 年/月/日三段日期输入框；字段元数据 `editable=0` 时仍只读回显；未配键保持印刷文本。
   - `.q-dept-sign` 行内 flex、签名框 90px、日期段不收缩。
2. `frontend/src/core/views/docSheetConfigs.js`
   - 上述四类（五张）单据的每个会签子区各绑独立 `signKey/dateKey`（性能/工艺分开，不再共用）。
3. `tools/migrate-qc-dept-sign-20261215.sql`（已进 `tools/db-migrations.txt`）
   - 5 张头表共 **28 个物理列**：`qc_bhc`/`qc_bhc_cp`/`qc_bhz`/`qc_jjf`/`qc_scp`；
   - 28 条 `yj_field`（`editable=1, hidden=1, visible=1, place=header`）；
   - 12 个字段名 × en / zh-TW 译名 + 28 列中文 `MS_Description`；
   - 幂等；脚本自检 `[PASS]`。**正式库 + 测试库**均已执行。
4. 回归钉子：`frontend/src/core/views/qcDeptSign20261215.test.js`
   - 钉住每个会签子区的键、渲染层真的出输入框、迁移 28 列/字段/译名、BHCP 的独立头表 `qc_bhc_cp`。

## 验证证据

- 单元测试：`node --test src/core/views/qcDeptSign20261215.test.js ...` 全绿；
  全量前端测试 3135 项里仅 1 项**与本次无关**的既有失败
  （`recordSheetConfigs.livedb.test.js` 发现活库多出 `RD_EXTRA_REC_FILE` archive 面板 —— 别的任务的新面板，
  不是本任务引入）。
- 数据库：`HSDZ_MES` 与 `HSDZ_MES_TEST` 各跑一次迁移，均输出
  `[PASS] 质量单据部门会签签名/日期已可填(28 列 + 28 字段 + 24 译名)`。
- 界面（ego-browser，5173 源码版，测试库 `YJ_TEST`）：五张单各新建草稿、填不同姓名与不同日期、保存后查库：
  - `SCP-2026-12-0001` → `研发部签名=张三/2026-12-11`、`产品开发部签名=李四/2026-12-12`、`品质部签名=王五/2026-12-13`
  - `BHC-2026-12-0001` → 陈一/陈二/陈三（三组日期 12-01/02/03）
  - `BHZ-2026-12-0001` → 赵一/赵二（12-04/05）
  - `JJF-2026-12-0001` → 孙一/孙二/孙三（12-06/07/08）
  - `BHCP-2026-12-0001` → 周一/周二/周三（12-09/10/11）
  - SCP 刷新页面后 12 个输入框回显库值（持久化）。
  - 测试单已由 `cleanup.sql` 清理（输出 `left_head=0 left_status=0`），清理脚本带测试库硬闸门。
- 截图：`round-20.png`（SCP 最终版）、`round-23.png`（BHC）、`round-24.png`（BHZ）、
  `round-25.png` / `round-28.png`（JJF）、`round-26.png`（BHCP）；脚本同名 `.mjs` 可复跑。

## 复跑

```powershell
# 1) 迁移(两账套;生产先、测试后)
cd tools
$env:YINJIA_SQL_DB='HSDZ_MES';      java -cp lib\mssql-jdbc.jar DbSync.java run migrate-qc-dept-sign-20261215.sql
$env:YINJIA_SQL_DB='HSDZ_MES_TEST'; java -cp lib\mssql-jdbc.jar DbSync.java run migrate-qc-dept-sign-20261215.sql
# 2) 回滚测试单(仅测试库)
java -cp lib\mssql-jdbc.jar SqlRunner.java "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=false" yinjia env archive\_qc-dept-sign-20261215\cleanup.sql
# 3) 前端回归
cd ..\frontend; node --test src/core/views/qcDeptSign20261215.test.js
```
