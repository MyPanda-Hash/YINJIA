# 研发管理·产品变更申请单清理留档（生产正式账套 HSDZ_MES，RD_CHANGE 全部删除）

- 执行日期：2026-12-15 13:24–13:33（服务器本地时间）
- 位置：生产服务器 36.140.66.163:8090 的正式账套 `HSDZ_MES`
- 用户指令：「产品变更申请也删」。经问答卡（question-45）确认：RD_CHANGE 共 20 张、实测没有任何一张 B-97-02 → 用户选择「全部删除这 20 张产品变更申请单及关联留痕」；任务卡调整 task-adjust-46 确认口径改为全部删除。
- 与上一轮的关系：上一轮（2026-12-15 12:17–12:26）只清理了产品信息表/规格书，留档见 `tools/archive/_cleanup-rd-keep-b9702-20261215/README.md`。

## 1. 清理结果

| 表 | 清理前 | 删除（= 备份表行数） | 清理后 | 库内备份表 |
|---|---:|---:|---:|---|
| rd_change_head | 20 | 20 | **0** | `rd_bak_20261215_change_head` |
| rd_change_detail | 140 | 140 | **0** | `rd_bak_20261215_change_detail` |
| yj_doc_status（panel_code=RD_CHANGE） | 20 | 20 | **0** | `rd_bak_20261215_change_doc_status` |
| yj_form_approval（panel_code=RD_CHANGE） | 33 | 33 | **0** | `rd_bak_20261215_change_form_approval` |
| yj_message（面板编码=RD_CHANGE） | 91 | 91 | **0** | `rd_bak_20261215_change_message` |
| yj_usage_log（panel_name=产品变更申请单 且有单号） | 59 | 59 | **0** | `rd_bak_20261215_change_usage_log` |
| **合计** | **363** | **363** | **0** | 6 张 |

被删的 20 张产品变更申请单（清理前实测）：

`CHG-2026-10-0001`、`CHG-2026-11-0001` ~ `CHG-2026-11-0017`、`CHG-2026-12-0001`、`CHG-2026-12-0002`
（产品编号分布：A-54-08 八张、C-95-01 两张、A-48-43 / A-48-38 / A-54-11 各一张；另有 8 张产品编号为空；**0 张产品编号为 B-97-02**；明细 140 行均为「部门评审意见」表区，也不含 B-97-02 / 除铅汞 / PI-2026-12-0144 / SD-2026-12-0010 字样）

### 未清掉的日志

`yj_usage_log` 清理后还剩 21 行（panel_name=产品变更申请单），全部是 `doc_no IS NULL` 的历史动作日志（按「按单号关联」口径保留，与上一轮处理一致）。

### 未动/无关联的表

`yj_attachment`、`yj_doc_annotation`、`yj_doc_modify_log`、`yj_plan_term`、`yj_doc_batch`、`form_flow_link`、`yj_archive_change_log`、`yj_ext_bind_log`、`yj_barcode_label_log`、`rd_dev_task` 对 RD_CHANGE / 这 20 个单号均查无记录（0 条），无附件文件需要处理。

事务内断言：35 张范围外表行数全部未变（含 `rd_prod_info_head` / `rd_spec_doc_detail` / `rd_mold_proc_head`=50 / `rd_asm_proc_head`=32 / `rd_insp_plan_head`=33 / `rd_x_sinter_head`=16 / `rd_approval`=67 等）。

## 2. 备份与回滚

### 2.1 整库备份

- 文件：`C:\yinjia\backup\pre-cleanup-rd-change-20261215.bak`
- 大小 416,403,968 字节；SHA256 `979211B48A6667A040B6C6287A07E6E24F85A3B57BCABA9D04DDFFD660C1B416`；mtime 2026-12-15 13:25:59
- `RESTORE VERIFYONLY` → 「文件 1 上的备份集有效」
- 整库还原：维护窗口停应用 → `RESTORE DATABASE [HSDZ_MES] FROM DISK = N'C:\yinjia\backup\pre-cleanup-rd-change-20261215.bak' WITH REPLACE` → 起应用。该备份时点 = 上一轮清理之后、本轮清理之前。

### 2.2 按表备份（精确回补被删行）

6 张 `rd_bak_20261215_change_*` 表（行数见 §1）保存了删除前的原始行（含 id/时间戳等全部列）。回补示例（停写；identity 列用 IDENTITY_INSERT）：

```sql
SET IDENTITY_INSERT dbo.rd_change_head ON;
INSERT INTO dbo.rd_change_head SELECT * FROM dbo.rd_bak_20261215_change_head;
SET IDENTITY_INSERT dbo.rd_change_head OFF;
-- 其余：rd_change_detail / yj_doc_status / yj_form_approval / yj_message / yj_usage_log
-- 对应备份表：rd_bak_20261215_change_detail / _change_doc_status / _change_form_approval / _change_message / _change_usage_log
```

## 3. 验收查询

```text
rd_change_head                                      = 0   （前 20）
rd_change_detail                                    = 0   （前 140）
yj_doc_status(panel_code=RD_CHANGE)                 = 0   （前 20）
yj_form_approval(panel_code=RD_CHANGE)              = 0   （前 33）
yj_message(面板编码=RD_CHANGE)                      = 0   （前 91）
yj_usage_log(产品变更申请单, doc_no IS NOT NULL)    = 0   （前 59）
yj_usage_log(产品变更申请单, doc_no IS NULL)        = 21  （保留）
6 张 rd_bak_20261215_change_* 备份表合计             = 363
```

独立复核（提交后）：任何面板下都查不到这 20 个变更单号在 yj_usage_log / yj_message / yj_form_approval / yj_attachment / yj_doc_annotation / yj_doc_modify_log 中的记录。

## 4. 遗留与观察（未在本次改动）

1. **5 张烧结工艺清单的「变更来源单号」仍指向已被删除的变更单**：`rd_mold_proc_head` 中 `MP-2026-11-0016`→CHG-2026-10-0001、`MP-2026-11-0017`→CHG-2026-11-0001、`MP-2026-11-0018`→CHG-2026-11-0002、`MP-2026-11-0019`→CHG-2026-11-0003、`MP-2026-11-0020`→CHG-2026-11-0004。这些是其他面板的独立业务单据（本次口径未授权改其内容），保持原样；如需清空这 5 个引用字段请另行确认。
2. **产品信息表又出现 3 张空白草稿（不是本次 RD_CHANGE 操作、也不是上一轮清理产生的）**：复核时 `rd_prod_info_head`=4 —— `PI-2026-12-0144`（B-97-02）+ `PI-2026-12-0225`（admin，2026-12-15 12:49:49 新建，12:49:52 已标记 canceled=Y）+ `PI-2026-12-0228`、`PI-2026-12-0229`（Lily/张莉，13:17:25 新建，产品编号/名称均为空）。本轮事务前快照即是 4，事务内/后未变。如需把这几张空白草稿也清掉请告知。

## 5. 复算用查询

```sql
SELECT COUNT(*) FROM rd_change_head;                                        -- 0
SELECT COUNT(*) FROM rd_change_detail;                                      -- 0
SELECT COUNT(*) FROM yj_doc_status WHERE panel_code='RD_CHANGE';            -- 0
SELECT COUNT(*) FROM yj_form_approval WHERE panel_code='RD_CHANGE';         -- 0
SELECT COUNT(*) FROM yj_message WHERE 面板编码='RD_CHANGE';                 -- 0
SELECT COUNT(*) FROM yj_usage_log WHERE panel_name=N'产品变更申请单' AND doc_no IS NOT NULL; -- 0
SELECT name, SUM(p.rows) AS n FROM sys.tables t JOIN sys.partitions p ON p.object_id=t.object_id AND p.index_id IN (0,1)
 WHERE t.name LIKE 'rd_bak_20261215_change_%' GROUP BY name ORDER BY name;   -- 6 表共 363
```
