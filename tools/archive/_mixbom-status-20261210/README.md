# 混料物料清单「有没有状态要求」取证(2026-12-10)

## 问题

> 扫码混料调用的混料物料清单是不是没有状态要求,草稿状态也可以。我们现在是默认草稿状态。

## 结论(代码取证)

**扫码混料对混料物料清单没有任何审批状态要求** —— 唯一的取数口径是
`backend/src/main/java/com/yinjia/mes/service/MixBomService.java` 的 `of(productCode)`,
它的 WHERE 只有三条,全是「作废类」过滤:

| 条件 | 含义 |
|---|---|
| `ISNULL(b.asp_cancel,'N') <> 'Y'` | 行没被软删 |
| `ISNULL(b.[状态],N'启用') <> N'停用'` | 表头业务状态不是「停用」 |
| `NOT EXISTS (yj_doc_status ... canceled='Y')` | 单据没被「删除单据」作废 |

**没有** `yj_doc_status.archived / shr / pending / saved` 任何一条 ——
也就是说 `MIX_BOM` 清单无论
**草稿 / 审批中 / 已归档 / 已审核**,扫码混料都照样能取到。

调用链(同一条口径,不会各读各的):
`MixScanService.bomRowsOf/bomOf/formulaVersionOf/requireAllConfirmed`
→ `MixBomService.rowsOf/of`。

## 关于「我们现在是默认草稿状态」

- 面板注册 `tools/migrate-mix-bom-20261118.sql`: `config={"headDefaults":{"状态":"启用"}}`,
  且该 `状态` 是**自维护下拉**(启用 / 停用),不接审批流。
- 显示出来的「草稿」是 `QueryService.docStatus()` 的兜底文案:该面板没有 `yj_doc_status` 行
  (或行里没有 archived/shr/pending 等标志)时一律显示「草稿」——
  **它不是「未归档所以不能取数」的意思**,对扫码混料没有任何影响。

## 现场数据(两账套实查,只读)

| 库 | `bs_mix_bom` 行数 | 单据数 |
|---|---|---|
| HSDZ_MES(正式) | **0** | 0 |
| HSDZ_MES_TEST(测试) | 2 | 1(`MIX-2026-11-0001`,状态=启用,产品 C-95-13,2 行) |

正式账套 0 行 ⇒ 正式库现在**扫码混料带不出任何料**,与状态无关,是清单本身还没生成。
原因:`ProcBomArchiveSyncService.syncSinterProc` 只在 **烧结工艺清单 / X烧结工艺清单归档那一刻**
才往 `bs_mix_bom` 写;正式库目前 `RD_MOLD_PROC` 2 张、`RD_X_SINTER` 0 张,而 `yj_doc_status`
里 **已归档 = 0 张** ⇒ 从来没有触发过同步。

## 复跑方式

```powershell
cd tools; $env:YINJIA_SQL_PASS='<密码>'
java -Dstdout.encoding=UTF-8 -cp lib/mssql-jdbc.jar archive/_mixbom-status-20261210/Q.java HSDZ_MES        archive/_mixbom-status-20261210/q01-status.sql
java -Dstdout.encoding=UTF-8 -cp lib/mssql-jdbc.jar archive/_mixbom-status-20261210/Q.java HSDZ_MES_TEST   archive/_mixbom-status-20261210/q01-status.sql
java -Dstdout.encoding=UTF-8 -cp lib/mssql-jdbc.jar archive/_mixbom-status-20261210/Q.java HSDZ_MES_TEST   archive/_mixbom-status-20261210/q02-coverage.sql
java -Dstdout.encoding=UTF-8 -cp lib/mssql-jdbc.jar archive/_mixbom-status-20261210/Q.java HSDZ_MES        archive/_mixbom-status-20261210/q03-sinter.sql
```

`Q.java` 是只读探针(拒绝 INSERT/UPDATE/DELETE/MERGE/DROP/TRUNCATE/ALTER/CREATE)。
`q01-status.sql` 里「状态」用了 `MAX()` 包裹:该面板是单表 doc 模式,`状态` 只是行上的一个列,
SQL Server 不容许在 SELECT 里裸用非聚合列(首次探针即因此报 8120)。
