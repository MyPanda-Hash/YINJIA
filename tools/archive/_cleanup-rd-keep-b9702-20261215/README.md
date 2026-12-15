# 研发管理·产品文件清理留档（生产正式账套 HSDZ_MES，只保留 B-97-02）

- 执行日期：2026-12-15（中午 12:17–12:26，服务器本地时间）
- 目标：生产服务器 36.140.66.163:8090（正式账套 `HSDZ_MES`）
- 用户指令：清理研发管理模块的产品信息表、规格书、组装工艺那些，只保留 B-97-02 的数据，没有就不用管，只清理研发管理模块这几个地方；立项申请不要动。
- 范围确认（问答卡）：烧结工艺清单（含 X烧结页签）+ 组装工艺清单 + 出货检验计划表 也只看 B-97-02；关联留痕彻底清理；只清正式账套；按「产品编号」精确等于 `B-97-02` 匹配。

## 1. 执行结果概览

| 面板 | 清理前（头表） | 其中 B-97-02 | 清理后 | 结论 |
|---|---:|---:|---:|---|
| 产品信息表 RD_PROD_INFO | 88 | 1（PI-2026-12-0144） | **1** | 清理其余 87 张 |
| 规格书 RD_SPEC_DOC | 56 | 1（SD-2026-12-0010） | **1** | 清理其余 55 张 |
| 烧结工艺清单 RD_MOLD_PROC | 50 | 0 | 50 | 无 B-97-02，按「没有就不用管」整表不动 |
| X烧结工艺清单 RD_X_SINTER | 16 | 0 | 16 | 无 B-97-02，整表不动 |
| 组装工艺清单 RD_ASM_PROC | 32 | 0 | 32 | 无 B-97-02，整表不动 |
| 出货检验计划表 RD_INSP_PLAN | 33 | 0 | 33 | 无 B-97-02，整表不动 |

清理后两面板仅剩下列单据（产品编号精确匹配 B-97-02）：

| 面板 | 单据编号 | 产品编号 | 产品名称 | 明细行 |
|---|---|---|---|---:|
| 产品信息表 | `PI-2026-12-0144` | B-97-02 | 除铅汞烧结炭棒 | 1 |
| 规格书 | `SD-2026-12-0010` | B-97-02 | 除铅汞烧结炭棒 | 32 |

## 2. 删留明细（按表）

共删除 **1,763 行**；12 张 `rd_bak_20261215_*` 备份表保存了全部被删行。

| 原表 | 清理前 | 删除（= 备份表行数） | 清理后 | 备份表 |
|---|---:|---:|---:|---|
| rd_prod_info_head | 88 | 87 | 1 | `rd_bak_20261215_prod_info_head` |
| rd_prod_info_detail | 112 | 111 | 1 | `rd_bak_20261215_prod_info_detail` |
| rd_spec_doc_head | 56 | 55 | 1 | `rd_bak_20261215_spec_doc_head` |
| rd_spec_doc_detail | 462 | 430 | 32 | `rd_bak_20261215_spec_doc_detail` |
| yj_doc_status（两面板） | 144 | 142 | 2 | `rd_bak_20261215_doc_status` |
| yj_form_approval（两面板） | 175 | 168 | 7 | `rd_bak_20261215_form_approval` |
| yj_attachment（两面板） | 24 | 24 | 0 | `rd_bak_20261215_attachment` |
| yj_doc_annotation（两面板） | 1 | 1 | 0 | `rd_bak_20261215_doc_annotation` |
| yj_doc_modify_log（两面板） | 8 | 8 | 0 | `rd_bak_20261215_doc_modify_log` |
| yj_message（两面板） | 273 | 266 | 7 | `rd_bak_20261215_message` |
| yj_usage_log（面板名 产品信息表/规格书） | 552 | 399 | 153 | `rd_bak_20261215_usage_log` |
| rd_dev_task | 76 | 72 | 4 | `rd_bak_20261215_dev_task` |
| **合计** | 1,971 | **1,763** | 208 | 12 张 |

删除判据（全部在同一个事务内执行，删除行数逐表与备份行数相等才提交）：

- 待删产品信息表单据集 `#del_pi` = `rd_prod_info_head` 中 `ISNULL(产品编号,'') <> N'B-97-02'` 的单据编号（87 个，含 40 张产品编号为空/空白的单据）；
- 待删规格书单据集 `#del_sd` = `rd_spec_doc_head` 中 `ISNULL(产品编号,'') <> N'B-97-02'` 的单据编号（55 个，含 26 张产品编号为空的）；
- 头表按各自待删集合删；明细按 `单据编号 IN 待删集合` 删；
- `yj_doc_status` / `yj_form_approval` / `yj_attachment` / `yj_doc_annotation` / `yj_doc_modify_log` / `yj_message` / `yj_usage_log` 按 `panel_code`（或 `panel_name`）+ 待删单号双条件删；`yj_usage_log` 用面板中文名 `产品信息表` / `规格书`；
- `rd_dev_task` 按 `源单据号 IN #del_pi` 删（76 行中 72 行属于其他产品信息表，4 行属于 B-97-02 保留）；
- `yj_doc_batch`、`form_flow_link`、`yj_archive_change_log`、`yj_ext_bind_log`、`yj_plan_term`、`rd_spec_assign`、`yj_barcode_label_log` 查无本两面板/本批单号的关联，未动。

### 保留单据的留痕（未删）

| 项 | 产品信息表 PI-2026-12-0144 | 规格书 SD-2026-12-0010 |
|---|---:|---:|
| 明细 | 1 | 32 |
| yj_doc_status | 1 | 1 |
| yj_form_approval | 5 | 2 |
| yj_message | 6 | 1 |
| yj_usage_log（doc_no 命中） | 6 | 10 |
| rd_dev_task | 4（四个目标面板各 1） | — |

### 未纳入清理的表（事务内断言行数全部未变，21 张）

`rd_mold_proc_head`(50) / `rd_mold_proc_detail`(447) / `rd_x_sinter_head`(16) / `rd_x_sinter_detail`(103) / `rd_asm_proc_head`(32) / `rd_asm_proc_detail`(226) / `rd_insp_plan_head`(33) / `rd_insp_plan_detail`(205) / `rd_approval`(67) / `rd_approval_detail`(0) / `rd_plan`(17) / `rd_plan_detail`(0) / `rd_progress`(1) / `rd_progress_detail`(0) / `rd_change_head`(20) / `rd_change_detail`(0) / `rd_prod_doclist_head`(1) / `rd_prod_doclist_detail`(0) / `rd_dom_test_head` / `rd_filter_eff_head` / `rd_alkaline_head`。

立项申请（rd_approval 67 张及明细）未动；基础档案、`yj_std_lib` 标准库、`rd_sinter_tolerance` 公差标准库、`yj_share_file`、号池 `s_allno`、元数据（`yj_panel` / `yj_field` 等）均未动。

### 说明：未清掉的孤儿使用日志

`yj_usage_log` 清理后仍有 153 行（面板名=产品信息表/规格书）：16 行属于保留单据 + 131 行 `doc_no IS NULL` 的动作日志 + 6 行指向早已不存在的旧单据号（PI-2026-10-0013×4、PI-2026-10-0005×1、PI-2026-09-0002×1）。这些行没有可关联的现存单号，按「按单号关联」未删；如需连同历史无主日志一起清空请另行确认。

## 3. 备份与回滚

### 3.1 整库备份（首选回滚）

- 文件：`C:\yinjia\backup\pre-cleanup-rd-keep-b9702-20261215.bak`
- 大小 415,355,392 字节；SHA256 `7208EB740F23275AFA192A6047C3FCA69F4A7CA2A5424865AED1FFF61CE65236`；mtime 2026-12-15 12:17:17
- `RESTORE VERIFYONLY FROM DISK = N'C:\yinjia\backup\pre-cleanup-rd-keep-b9702-20261215.bak'` → 「文件 1 上的备份集有效」
- 回滚：维护窗口内停应用 → `RESTORE DATABASE [HSDZ_MES] FROM DISK = N'C:\yinjia\backup\pre-cleanup-rd-keep-b9702-20261215.bak' WITH REPLACE` → 起应用。注意整库还原会同时回退 12:17 之后的其他改动。

### 3.2 按表备份（精确回补被删行）

12 张 `rd_bak_20261215_*` 表（见 §2 表）保存删除前的原始行（含 id/时间戳等全部列，不含 B-97-02 的保留行）。回补示例（需停写，identity 列用 IDENTITY_INSERT）：

```sql
SET IDENTITY_INSERT dbo.rd_prod_info_head ON;
INSERT INTO dbo.rd_prod_info_head SELECT * FROM dbo.rd_bak_20261215_prod_info_head;
SET IDENTITY_INSERT dbo.rd_prod_info_head OFF;
-- 其余表同法：rd_prod_info_detail / rd_spec_doc_head / rd_spec_doc_detail /
-- yj_doc_status / yj_form_approval / yj_attachment / yj_doc_annotation /
-- yj_doc_modify_log / yj_message / yj_usage_log / rd_dev_task
```

### 3.3 附件文件

- 24 个附件文件（9,552,879 字节）从 `C:\yinjia\uploads\attachments` 移出，已打包：`C:\yinjia\backup\attachments-rd-cleanup-20261215.zip`（24 项，8,823,114 字节；SHA256 `C2DE8EAF6B0016FA56B4260E9A93F7AC027F00A4C71890C0A915B610C7145A13`）
- 回滚文件：解压 zip 到 `C:\yinjia\uploads\attachments`；元数据从 `rd_bak_20261215_attachment` 回补。
- 这些附件的归属单据（PI-2026-10-0021 等 23 张产品信息表）已删；保留单据 B-97-02 原本没有附件。

## 4. 验收证据

```text
清理后：
rd_prod_info_head   = 1  （PI-2026-12-0144，产品编号 B-97-02）
rd_spec_doc_head    = 1  （SD-2026-12-0010，产品编号 B-97-02）
rd_prod_info_detail = 1
rd_spec_doc_detail  = 32
yj_doc_status(两面板)= 2
yj_form_approval(两面板)= 7
yj_message(两面板)   = 7
rd_dev_task          = 4（全部源单据号=PI-2026-12-0144）
yj_attachment / yj_doc_annotation / yj_doc_modify_log（两面板）= 0 / 0 / 0
yj_usage_log（doc_no=两张保留单据）= 16
未动面板头表：rd_mold_proc_head=50 / rd_x_sinter_head=16 / rd_asm_proc_head=32 / rd_insp_plan_head=33 / rd_approval=67 / rd_change_head=20
```

- 线上页面（ego 浏览器，正式 YINJIA-MES 工厂）：`#/panelx/list/RD_PROD_DOCLIST`「产品文件列表」只剩一行 `B-97-02 除铅汞烧结炭棒`（规格书/烧结/组装/出货计划状态按库推导）。截图：`proddoclist-after-20261215.png`。
  - 截图中规格书显示「开发中」而不是早先截图的「开发审核中」：原因是 SD-2026-12-0010 在 2026-12-15 10:08:49 被陈秀丽驳回（REJECT，「填写有误」），早于本次清理；保留的 2 条规格书审批记录原样保留。

### 执行副产物（已清理）

切回正式账套后用浏览器直接打开「产品信息表」页面，系统自动新建了一张空白草稿 `PI-2026-12-0224`（admin，12:23:43，产品编号/名称全空）并写了 1 条 `yj_doc_status` 与 1 条 `yj_usage_log`（id 250159，提交）。发现后已删除（head 1 / status 1 / usage 1），复核回到 `rd_prod_info_head=1`、状态 1；该空草稿与 B-97-02 无关。

## 5. 复算用查询

```sql
SELECT 单据编号, 产品编号 FROM rd_prod_info_head;          -- 1 行 B-97-02
SELECT 单据编号, 产品编号 FROM rd_spec_doc_head;           -- 1 行 B-97-02
SELECT name, SUM(rows) OVER (PARTITION BY name) FROM (
  SELECT t.name, p.rows FROM sys.tables t JOIN sys.partitions p ON p.object_id=t.object_id AND p.index_id IN (0,1)
  WHERE t.name LIKE 'rd_bak_20261215_%') x ORDER BY name;  -- 12 张备份表 1763 行
SELECT COUNT(*) FROM rd_prod_info_head  WHERE 产品编号=N'B-97-02'; -- 1
SELECT COUNT(*) FROM rd_spec_doc_head   WHERE 产品编号=N'B-97-02'; -- 1
```
