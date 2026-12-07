# _qc-proc-insp-detail-207-20261207 —— 出货检验两张明细表 error 207 排查与回正

## 1. 现场现象（2026-12-07 13:20 左右，用户截图）

- 左栏「品质管理 → 出货检验（功能）明细表 / 出货检验（表观）明细表」两张 flat 报表**整片空白**，
  顶部连出 4 条红条：
  `服务异常：PreparedStatementCallback; uncategorized SQLException for SQL [SELECT t.id AS __id, …]; SQL state [S0001]; error code [207]; 列名 '检验结论' 无效。`
- 表头还带着**旧列**（检验项目 / 检验要求 / 检验方法 / 实测数值 / 结果判断 / 检验员 / 检验数量 / 总结论）。

## 2. 复现（线上只读）

```text
POST http://36.140.66.163:8090/api/px/queryFormDataList {panelCode:QC_PROC_INSP_DETAIL}
→ 500 error code [207] 列名 '检验结论' 无效
POST … {panelCode:QC_ASM_INSP_DETAIL}
→ 500 error code [207] 列名 '检验结论' 无效（同一条 SQL，只换了视图名）
```

生成的 SELECT（后端 `QueryService` 按 `yj_field` 拼）列序：

```text
内部批次 → 检验结论 → 检验项目 → 检验意见 → 检验要求 → 检验方法 → 实测数值
→ 结果判断 → 检验员 → 检验数量 → 总结论 → 工单行id
```

= **12-02「一单一行」的 2 个新列 + 11-23 的 8 个旧列 + 隐藏工单行id** 混在一起 ⇒ 说明
`yj_field` 被"加了新列又回填旧列"，而视图是旧口径。

## 3. 取证：三方对照

| 对象 | 出问题的正式库 `HSDZ_MES`（修复前） | 开发机两账套（修复前） | 应有的口径 |
|---|---|---|---|
| `v_qc_proc_insp_detail` | **20 列**（检验项目…总结论 + 工单行id，无 检验结论/检验意见） | 14 列（一单一行） | 14 列 |
| `v_qc_asm_insp_detail` | **20 列**（同上） | 14 列 | 14 列 |
| `yj_field`（每张面板） | **21 行** = 13 规范 + 8 旧列 | 13 行 | 13 行（12 可见 + 隐藏 工单行id） |
| 视图行数 / 单据数 | 功能 2553 / 430（424 张单被放大成多行）；表观 1037 / 390（390 张全放大） | 430 / 430、389 / 389 | 一单一行 |

`yj_field` 的 id 顺序把"谁后插进来"钉死了（表观面板为例）：

```text
20086…20095  11-24 建表的 10 个基础列
20260        检验结论   ← 2026-12-02 一单一行脚本插入
20262        检验意见   ← 2026-12-02
20399 检验项目 / 20400 检验要求 / 20401 检验方法 / 20402 实测数值
20403 结果判断 / 20404 检验员 / 20405 检验数量 / 20406 总结论
              ↑ 这 8 行 id **大于** 12-02 那批 ⇒ 是 12-02 之后被重新插回来的
```

## 4. 根因

`tools/migrate-qc-insp-detail-panels-resync-20261207.sql`
（远端提交 `92d71ecce`「迁移链补记(出货检验明细表按当前列补建 + 8 条未记账脚本落账)」，
**不在本次工作区的 HEAD 里**，只在 `origin/main`）：

- 脚本按 **2026-11-23 的旧列**（`检验项目/检验要求/检验方法/实测数值/结果判断/检验员/检验数量/总结论`）
  `CREATE OR ALTER VIEW` 了两个视图；
- 又用 `INSERT … WHERE NOT EXISTS` 把 12-02 一单一行脚本**已经删掉**的 8 个 `yj_field` 行插回去；
- 但它**不会删** 12-02 新增的 `检验结论 / 检验意见`。

结果：`yj_field` 里保留着 12-02 的新列、视图却退回 11-23 的旧列 ⇒ 面板拼出来的 SELECT 必然撞
`列名 '检验结论' 无效`（SQL Server 按列序报第一个不存在的列，所以报的是 检验结论 而不是 检验项目）。

执行时间（`yj_schema_log` 实测）：

```text
migrate-qc-insp-detail-panels-resync-20261207.sql   HSDZ_MES       2026-12-07 11:03:15
                                                   HSDZ_MES_TEST  2026-12-07 11:03:26
migrate-qc-ship-detail-one-row-20261202.sql         HSDZ_MES       2026-12-06 16:44:24  ← 12-02 口径本来是好的
```

脚本头注的理由是「本机两账套 yj_schema_log 里没有记账、实测对象也确实没落地」——
那是**另一个库/另一个 checkout** 的现状；正式库和开发机两账套的对象都在、都是 12-02 的一单一行口径
（12-02 脚本 12-06 16:44 才刚在生产两账套跑过，见部署台账 #105）。这条"补记"脚本被一并跑到了生产，
把 12-02 的口径整代回退。

## 5. 处置

1. **回正生产两账套**（正式 + 测试）：重跑 `tools/migrate-qc-ship-detail-one-row-20261202.sql`
   （`Exec.java --apply`）。断言通过：视图 14 列、无旧列、一单一行；`yj_field` 13 行。
2. **加链尾守卫**：新增 `tools/migrate-qc-insp-detail-one-row-restore-20261207.sql`
   （= 12-02 口径的可重跑版 + 全量断言 + 译名保底），已登记进 `tools/db-migrations.txt` 末尾。
   以后即使 resync 那条被重放，链尾也会把状态拉回一单一行。
   本脚本在 4 个库都跑过并通过：开发机 `HSDZ_MES` / `HSDZ_MES_TEST`（DbSync run）、
   生产 `HSDZ_MES` / `HSDZ_MES_TEST`（13:31，`yj_schema_log` 943 行、hash `d134da1009…`）。
3. 说明：后端面板元数据有 **30s TTL 快照缓存**（`PanelRegistry.TTL_MS = 30_000`），
   改库后要等一个 TTL 或重启才生效 —— 本次修完等 35s 复验即从 500 变 200。

## 6. 修复后验收（线上实测）

```text
GET  /  入口 assets/index-C5V8xVMF.js（服务器 build 2026-12-07 13:12:50）
POST /api/px/queryFormDataList {QC_PROC_INSP_DETAIL}
  → code=200 total=430  列 = 单据日期…内部批次, 检验结论, 检验意见（无 检验项目…总结论）
POST /api/px/queryFormDataList {QC_ASM_INSP_DETAIL}
  → code=200 total=390  同上
库侧：视图 430/430、390/390 一单一行；yj_field 13+13；旧列 0
```

## 7. 复跑方式

```powershell
# 库侧只读核对（任意库）
$env:YINJIA_SQL_HOST='36.140.66.163'   # 开发机省略
java -cp lib/mssql-jdbc.jar archive/_qc-proc-insp-detail-207-20261207/Q.java `
     archive/_qc-proc-insp-detail-207-20261207/q-before-after.sql HSDZ_MES

# 回正（幂等）
java -cp lib/mssql-jdbc.jar archive/_qc-proc-insp-detail-207-20261207/Exec.java `
     migrate-qc-insp-detail-one-row-restore-20261207.sql HSDZ_MES --apply
```

## 8. 遗留风险

`migrate-qc-insp-detail-panels-resync-20261207.sql` 仍在 `origin/main` 的迁移链里，
只要有人**改它的字节**（`DbSync` 按内容哈希判重）或在新库上手工跑它，就会再把视图退回 19 列。
两条防线：① 它引用的 11-23 旧列（`[检验结果]` 之类）在多数库已不存在，直接重跑会先报错；
② 链尾的 `one-row-restore` 会在下一次正式 sync 时拉回。**建议后续合并 `origin/main` 时把这条
resync 脚本改成"已是 14 列一单一行就直接 RETURN"，或直接下架它。**
