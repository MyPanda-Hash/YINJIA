# _migration-catchup-20261207 — 迁移链未记账复核与出货检验明细表补建

对应文档：`docs/development/迁移链补记与出货检验明细表补建-20261207.md`

## 内容

- `_baseline-snapshot-HSDZ_MES.json`：执行前元数据快照（`yj_field` 249 条 / `yj_panel` 6 条 /
  `yj_role_panel` 0 条 / 译名 21 条 / `yj_menu_node` 0 条 / qc_bhz/bhc/jjf/scp 列清单）。
- `_q-unlogged2.cjs`：列未记账清单（8 条）。
- `_q-baseline-verify.cjs` / `_q-testdb-drift.cjs` / `_q-view-drift.cjs` / `_q-insp-result.cjs` /
  `_q-plang.cjs`：逐条核对对象是否存在（视图/面板/字段/列/plang 关联键）。
- `_q-meta-snapshot.cjs`：生成上面的快照。
- `_q-baseline-3.cjs`：给 3 条被取代脚本写 `yj_schema_log`（有证据的定向 baseline）。
- `_q-baseline-testbatch.cjs`：测试库 2026-11-11 批次表脚本的定向 baseline。
- `_q-post-verify.cjs`：补跑/补建后的两库对照。
- `_q-pending-both.cjs`：两库 pending 复核（最终均 0）。

## 最终状态

| 账套 | DbSync sync |
|---|---|
| HSDZ_MES | 执行 0 / 跳过 894 / 失败 0 |
| HSDZ_MES_TEST | 执行 0 / 跳过 894 / 失败 0 |

四单回归 `FourDocAudit`：两库 `[PASS]`。

## 关键提醒

- 旧 `migrate-qc-insp-detail-panels-20261123.sql` / `...-doclinks...` 的 asm 视图引用
  `qc_asm_insp_detail.[检验结果]`，本机两库**没有**该列；已由
  `migrate-qc-insp-detail-panels-resync-20261207.sql` 按当前列补建并 baseline。
  **不要再 `DbSync run` 这两条旧脚本**。
- `migrate-qc-asm-insp-unlink-finish-in-20261112.sql` 的 `合格数量` 字段已不存在，
  自检必 FAIL；已 baseline（意图由后续结构满足：无 required 的 `%数量%` 字段）。
