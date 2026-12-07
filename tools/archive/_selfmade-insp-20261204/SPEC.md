# 自制物料检验 → 检验数据记录（自制） → 产成品入库 · 实现契约（2026-12-04）

> 本文件是本次任务的**唯一契约**。三个子 agent（DB / 后端 / 前端）都按本文件实现，不得自行改口径。
> 用户已确认的口径见 §1；任何与本文件冲突的猜测一律以本文件为准。

## 0. 先读

- `AGENTS.md` §2.1 多语言 / §2.2 数据库基线 / §2.3 两账套 / §5 高频错误铁律 / §2.7 Git
- `docs/development/数据库规范.md`（新表/新列/新字段必须满足）
- `docs/development/检验报告-长文本换行与打印-20261203.md`（改纸面前必读）
- 现有实现参考：`backend/.../QcCatalogService.java`（来料记录的建单/状态）、`ButtonService.inspAutoPurchaseIn`（检验→入库）、`inspRecNgGenerate`（检验记录→不合格品处理单）、`inspRecUnauditCascade`（弃审联动）

## 1. 已确认口径（不可改）

1. 链路：自制料录入（材料名 / 主批次 / 若干子批次）→ **保存即自动产生一张**「检验数据记录（自制）」（主批次一张，不按子批次拆）→ 检验人员打开记录、带入检验项、填数量/结果 → 审批通过 → 合格数量>0 生成「产成品入库单」草稿；检验结论=不合格 生成「不合格品处理单(自制物料)」草稿。
2. 检验项来源：`来料检验要求` + `来料检验要求(系列)`（BK 材料在「BK材料系列」页签），按 **物料编码** 精确匹配；匹配不到时把 **物料名称当物料编号** 再精确匹配一次；绝不模糊 LIKE。
3. 新面板：`QC_SELF_INSP_REC`，名「检验数据记录（自制）」，单号前缀 `ZZJY`，独立新表（不复用 `qc_insp_rec`）。页面/实现与来料「检验数据记录」同款（复用 `QcInspRecSheet.vue`）。
4. 菜单：品质管理 → 来料品质，**紧跟「检验数据记录」**。
5. 物料批次 = **主批次**（如 `261025`）；子批次不再作为记录粒度，只在记录备注里做汇总（如「子批次：261025-1、261025-2」）。
6. 生成记录失败**不允许影响自制料录入**：失败只 `log.warn`，录入照常保存成功；下次保存同一张单幂等重试补上。
7. 入库单：`产成品入库单 FINISH_IN` 草稿，`业务类型=其他入库`、`入库类别=自制加工入库`、`批号=主批次`、`实收数量=合格数量`，备注带来源。
8. 不合格：`检验结论=不合格` → `QC_BHZ`（不合格品处理单(自制物料)）草稿；与入库互不影响（让步接收时两张都出）。
9. 数量：表头 `送检数量 / 合格数量 / 不合格数量`（小数）。合格数量必填、>0 才入库；`0 ≤ 合格 ≤ 送检`、`合格+不合格 ≤ 送检`；前后端各校验一次。
10. 多语言：新面板名 + 新字段标签至少 `en`；UI 文案走 `tt()`。两账套都跑迁移。

## 2. 数据库契约

### 2.1 表

**`qc_self_insp_rec`（头表）**

| 列 | 类型 | 可空 |
|---|---|---|
| id | int IDENTITY PK | 否 |
| 单据编号 | nvarchar(120) | 否 |
| 单据日期 | nvarchar(40) | 是 |
| 物料名称 | nvarchar(400) | 是 |
| 物料编码 | nvarchar(200) | 是 |
| 主批次 | nvarchar(200) | 是 |
| 物料批次 | nvarchar(200) | 是 |
| 检验日期 | nvarchar(40) | 是 |
| 送检数量 | decimal(18,4) | 是 |
| 合格数量 | decimal(18,4) | 是 |
| 不合格数量 | decimal(18,4) | 是 |
| 文件编码 | nvarchar(60) | 是 |
| 检验依据 | nvarchar(60) | 是 |
| 检验结论 | nvarchar(1000) | 是 |
| 处理意见 | nvarchar(2000) | 是 |
| 检验人 | nvarchar(100) | 是 |
| 表单审核人 | nvarchar(100) | 是 |
| 备注 | nvarchar(1000) | 是 |
| 计量单位 | nvarchar(100) | 是 |
| 结果列数 | int | 是 |
| 入库单号 | nvarchar(400) | 是 |
| 不合格品处理单号 | nvarchar(400) | 是 |
| 来源单号 | nvarchar(200) | 是 |
| asp_user1 / asp_user2 | nvarchar(100) | 是 |
| asp_time1 / asp_time2 | datetime2 | 是 |
| asp_cancel | char(1) | 是（默认 'N'） |
| 备用1..备用20 | nvarchar(1000) | 是 |

**`qc_self_insp_rec_detail`（行表）**

| 列 | 类型 | 可空 |
|---|---|---|
| id | int IDENTITY PK | 否 |
| 单据编号 | nvarchar(120) | 否 |
| 检验项 | nvarchar(400) | 是 |
| 检测标准 | nvarchar(1000) | 是 |
| 检验方法 | nvarchar(2000) | 是 |
| 结果1..结果20 | nvarchar(400) | 是 |
| 单项判定 | nvarchar(40) | 是 |
| asp_* + 备用1..备用20 | 同头表 | 是 |

索引：PK(id)；`IX_qc_self_insp_rec_src ON qc_self_insp_rec(来源单号)`；`IX_qc_self_insp_rec_detail_no ON qc_self_insp_rec_detail(单据编号)`。

**`qc_bhz` 加列**：`检验数据记录单号 nvarchar(200) NULL`（幂等，动态 SQL）。

### 2.2 yj_panel

| 列 | 值 |
|---|---|
| panel_code | `QC_SELF_INSP_REC` |
| panel_name | `检验数据记录（自制）` |
| category | `单据` |
| mode | `doc` |
| head_table | `qc_self_insp_rec` |
| line_table | `qc_self_insp_rec_detail` |
| prefix | `ZZJY` |
| date_col | `单据日期` |
| page_size | 20 |
| detail_key | `items` |
| module_group | `品质管理` |
| panel_name_en | `In-house Inspection Data Record` |
| config | `{"approvalNotify":["fm"]}`（JSON，等价于来料记录） |

### 2.3 yj_field（label = col_name）

**header**

| seq | label | data_type / dict | ref | editable | required | hidden | visible |
|---|---|---|---|---|---|---|---|
| 10 | 单据编号 | 文本 | | 0 | 1 | 0 | 1 |
| 20 | 单据日期 | 日期 | | 1 | 1 | 0 | 1 |
| 30 | 物料名称 | 参照 | ref_panel=INV, ref_field=存货名称, display_field=存货名称 | 1 | 1 | 0 | 1 |
| 40 | 物料编码 | 参照 | INV/存货编码/存货名称 | 1 | 0 | 0 | 1 |
| 45 | 主批次 | 文本 | | 1 | 0 | 0 | 1 |
| 50 | 物料批次 | 文本 | | 0 | 0 | 0 | 1 |
| 60 | 检验日期 | 日期 | | 1 | 1 | 0 | 1 |
| 70 | 送检数量 | 小数 | | 1 | 0 | 0 | 1 |
| 80 | 合格数量 | 小数 | | 1 | 1 | 0 | 1 |
| 90 | 不合格数量 | 小数 | | 1 | 0 | 0 | 1 |
| 100 | 文件编码 | 文本 | | 0 | 0 | 0 | 1 |
| 110 | 检验依据 | 文本 | | 0 | 0 | 0 | 1 |
| 120 | 检验结论 | 标准库 `qc.insp_verdict` | | 1 | 1 | 0 | 1 |
| 130 | 处理意见 | 标准库 `qc.insp_disposal` | | 1 | 1 | 0 | 1 |
| 140 | 检验人 | 文本 | | 0 | 0 | 0 | 1 |
| 145 | 表单审核人 | 文本 | | 1 | 0 | 1 | 1 |
| 148 | 结果列数 | 整数 | | 1 | 0 | 1 | 0 |
| 149 | 入库单号 | 文本 | | 0 | 0 | 1 | 0 |
| 150 | 不合格品处理单号 | 文本 | | 0 | 0 | 1 | 0 |
| 151 | 来源单号 | 文本 | | 0 | 0 | 1 | 0 |
| 155 | 备注 | 文本 | | 1 | 0 | 0 | 1 |
| 158 | 计量单位 | 文本 | | 1 | 0 | 1 | 0 |

**query**

| seq | label | data_type | editable |
|---|---|---|---|
| 5 | 单据编号 | 文本 | 0 |
| 10 | 物料名称 | 参照 INV/存货名称/存货名称 | 0 |
| 20 | 物料编码 | 参照 INV/存货编码/存货名称 | 0 |
| 25 | 主批次 | 文本 | 0 |
| 30 | 物料批次 | 文本 | 0 |
| 40 | 检验日期 | 日期 | 0 |
| 45 | 合格数量 | 小数 | 0 |
| 50 | 检验结论 | 标准库 `qc.insp_verdict` | 0 |
| 55 | 入库单号 | 文本 | 0 |
| 60 | 检验人 | 文本 | 0 |

**detail**

| seq | label | data_type | editable | required |
|---|---|---|---|---|
| 10 | 检验项 | 标准库 `qc.insp_item` | 1 | 1 |
| 20 | 检测标准 | 文本 | 1 | 0 |
| 25 | 检验方法 | 文本 | 1 | 0 |
| 31..50 | 结果1..结果20 | 文本（width 60） | 1 | 0 |
| 60 | 单项判定 | 下拉框 `SELECT v FROM (VALUES (N'合格'),(N'不合格')) AS t(v)` | 1 | 1 |

宽度参照来料记录（物料名称 180 / 物料编码 140 / 主批次 130 / 物料批次 130 / 检验日期 120 / 三数量各 100 / 文件编码 120 / 检验依据 120 / 检验结论 300 / 处理意见 300 / 检验人 100 / 表单审核人 100 / 入库单号 160 / 不合格品处理单号 160 / 来源单号 140 / 备注 200 / 计量单位 80）。

**`QC_BHZ` 新字段**：`检验数据记录单号`，header，seq 151，文本，editable=0，required=0，hidden=1，visible=0。

### 2.4 权限

从 `yj_role_panel` 复制 `QC_INSP_REC` 的全部角色行到 `QC_SELF_INSP_REC`（role_id / can_approve / perms 原样）。

### 2.5 多语言

- 面板名 `检验数据记录（自制）` 插 10 个 locale（en / zh-TW / ja / ko / es / fr / de / ru / vi / th）。
- 字段标签：只补**全库还没有 en** 的新标签（本批预计没有；`主批次/子批次` 已有 en，`来源单号/入库单号/送检数量/合格数量/不合格数量` 已有多语言）。`检验数据记录单号` 若缺 en 补一条。

### 2.6 迁移要求

- 脚本：`tools/migrate-selfmade-insp-rec-20261204.sql`，幂等（`IF OBJECT_ID/IF NOT EXISTS/COL_LENGTH + sp_executesql`），同脚本内写表/关键列 `MS_Description`。
- 登记 `tools/db-migrations.txt` 末尾。
- 两账套都执行（先 HSDZ_MES 后 HSDZ_MES_TEST）；脚本自检三态（不存在=提示跳过 / 存在没改成功=RAISERROR / 成功=PASS）。
- 更新 `tools/db-inuse-tables.txt`（两张新表各一行 `table:...`）。
- 刷新 `docs/development/数据库表清单.md`：按文档头第 12 行的两条命令（`GenDbCatalogDump.java` + `gen-db-catalog.cjs`）；若生成器重写了无关内容，回退人工只补两张表两行。
- 跑 `verify/DbNormAudit.java` 两账套，必须 PASS（`YINJIA_SQL_PASS=Yinjia@2026`）。

## 3. 后端契约

### 3.1 新服务 `SelfmadeInspService`

`@Service`，只依赖 `JdbcTemplate` + `FormNoService`（**不得依赖 ButtonService**，避免循环依赖）。

`@Transactional public Map<String,Object> ensureRecord(String selfmadeDocNo, String user)`：

1. 读 `rd_selfmade_head`（材料名、主批次、单据编号）；`材料名` 或 `主批次` 为空 → 直接返回（不建单）。
2. 读 `rd_selfmade_detail` 子批次（按 id 升序），逗号/顿号拼成 `子批次：261025-1、261025-2` 写备注。
3. 解析物料：`bs_inv.存货名称 = 材料名`，**恰好 1 行**才取 `存货编码` / `计量单位`；0 或多行留空并 `log.warn`。
4. 幂等：`SELECT 单据编号 FROM qc_self_insp_rec WHERE 来源单号=? AND ISNULL(asp_cancel,'N')<>'Y'`。
   - 已存在：查 `yj_doc_status`；仅当仍是草稿（pending≠Y、shr 空、archived≠Y、canceled≠Y）**且表体为空、合格数量为空**时，`UPDATE` 物料名称/物料编码/主批次/物料批次/备注；否则跳过并 `log.info`。
   - 不存在：`formNoService.next("ZZJY", user)` 取号；`INSERT` 头表：`单据日期=检验日期=今天`、`物料名称=材料名`、`物料编码=解析值`、`主批次`、`物料批次=主批次`、`文件编码=YJ-QR-96`、`检验依据=YJ-Q-30`、`表单审核人=冯敏`、`检验人=user`、`备注=由自制料制程记录 <单号> 生成；子批次：…`、`来源单号=<制程单号>`；`MERGE yj_doc_status(... saved='Y')`。
5. 返回 `{created, updated, skipped}` 并在调用方日志打印。

调用点：`PxController.callButton` 里 `service.callButton(...)` **返回之后**（事务已提交），当 `panelCode=RD_SELFMADE` 且按钮 ∈ {保存, 保存新增, 保存为草稿, 新增流程, 新增} 时：
```java
try {
    Object no = result.getData() == null ? null : result.getData().get("编号");
    if (no != null && !String.valueOf(no).isBlank()) selfmadeInsp.ensureRecord(String.valueOf(no), currentUser());
} catch (RuntimeException e) {
    log.warn("[RD_SELFMADE] 自动生成检验数据记录（自制）失败，不影响录入保存：{}", e.getMessage(), e);
}
```
**必须 try/catch，绝不能把异常抛给前端。**

### 3.2 `ButtonService` 审批钩子

在 `audit()` 与「审批通过」两处、`inspRecNgGenerate(...)` 旁并列调用：

- `selfmadeInspInbound(panelCode, no, user)`：仅 `QC_SELF_INSP_REC`；读记录；`合格数量>0` 才做；幂等（`入库单号` 存活 or `form_flow_link QC_SELF_INSP_REC→FINISH_IN ACTIVE` 存在则跳过）；物料编码为空 → 抛可读异常「物料编码为空，无法生成产成品入库单」；构造 FINISH_IN 头/行并 `save(registry.panel("FINISH_IN"), head, false)`：
  - 头：`单据日期=今天`、`业务类型=其他入库`、`入库类别=自制加工入库`、`经手人=realNameOf(user)`、`备注=由检验数据记录（自制）<单号> 自动生成；自制物料 <物料名称>；主批次 <主批次>；合格 <合格数量>`；**不写** `外部单据号`。
  - 行：`产品编码`、`产品名称`、`规格型号`（按物料编码查 bs_inv）、`批号=物料批次（主批次）`、`实收数量=合格数量`、`计量单位`（记录优先，空则 bs_inv）、`仓库` 留空。
  - 回填 `qc_self_insp_rec.入库单号`；`form_flow_link`（source_line_key=`单号#记录id`）；`notifyAutoDraft("FINISH_IN", 入库单号, 记录单号, user)`。
- `selfmadeInspNg(panelCode, no, user)`：仅 `QC_SELF_INSP_REC`；`检验结论=不合格` 才做；幂等（`不合格品处理单号` 存活 or 链路 ACTIVE 则跳过）；构造 `QC_BHZ` 草稿并 `save`：
  - 头：`单据日期=今天`、`物料名称/物料编码/物料批次(=主批次)`、`生产数量=送检数量`（空则 合格+不合格）、`问题来源=制程`、`问题描述=处理意见`（空则 检验结论）、`备注=由检验数据记录（自制）<单号> 自动生成`、`检验数据记录单号=<ZZJY单号>`。
  - 回填 `qc_self_insp_rec.不合格品处理单号`；链路 `QC_SELF_INSP_REC→QC_BHZ`；`notifyAutoDraft("QC_BHZ", …)`。

### 3.3 弃审联动

在调用 `inspRecUnauditCascade(...)` 的同一位置加 `selfmadeInspUnauditCascade(panelCode, no, user)`：仅 `QC_SELF_INSP_REC`；把本记录生成的 FINISH_IN / QC_BHZ **草稿/修改中**作废并清回填；下游已审核/审批中则抛可读异常挡住弃审。

### 3.4 保存校验与防篡改

- `save()` 对 `QC_SELF_INSP_REC` 做数量校验（空值跳过）：`合格数量 ≥ 0`、`不合格数量 ≥ 0`、`送检数量` 非空时 `合格 ≤ 送检` 且 `合格+不合格 ≤ 送检`；不满足抛 `IllegalStateException`（中文可读）。
- `save()` 的 body 里对 `QC_SELF_INSP_REC` **移除** `入库单号 / 不合格品处理单号 / 来源单号`（这三个只由后端链路写，前端不得覆盖）。
- 不新增面板按钮（默认按钮组够用）；不注册 `PUSH_TARGETS`。

## 4. 前端契约

### 4.1 菜单

`frontend/src/business/menus.js`：在 `qcInspRec`（检验数据记录）之后插入：
```js
{ code: 'qcSelfInspRec', title: '检验数据记录（自制）', path: '/panelx/list/QC_SELF_INSP_REC', icon: 'Document', panelCode: 'QC_SELF_INSP_REC', operationName: '新增流程' },
```

### 4.2 纸面复用

- `PanelxList.vue`：`v-else-if="panelCode === 'QC_INSP_REC' || panelCode === 'QC_SELF_INSP_REC'"`，给 `QcInspRecSheet` 传 `:variant="panelCode === 'QC_SELF_INSP_REC' ? 'self' : 'incoming'"`。
- `QcInspRecSheet.vue`：新增可选 prop `variant`（默认 `incoming`）；抬头行使 computed `headRows`：
  - incoming = 现有 `QC_INSP_REC_HEAD_ROWS`（行为一字不改）
  - self = 新导出 `QC_SELF_INSP_REC_HEAD_ROWS`：

```js
[
  [{ label: '物料名称', key: '物料名称' }, { label: '主批次', key: '主批次' }],
  [{ label: '物料编码', key: '物料编码' }, { label: '物料批次', key: '物料批次', locked: true }],
  [{ label: '检验日期', key: '检验日期' }, { label: '送检数量', key: '送检数量' }],
  [{ label: '合格数量', key: '合格数量' }, { label: '不合格数量', key: '不合格数量' }],
  [{ label: '文件编码', key: '文件编码', locked: true }, { label: '检验依据', key: '检验依据', locked: true }],
]
```

- 标题右侧链接：incoming 保持「来料检验单号 → QC_INSP」；self 改为「制程记录 `<来源单号>` → `/rd/selfmadeEntry?docNo=<来源单号>`」。
- self 额外显示「入库单号 `<入库单号>` → `/panelx/list/FINISH_IN?docNo=…`」（`no-print`，有号才显示）；「不合格品处理单号」链接保持（self 跳 `QC_BHZ`，incoming 跳 `QC_TC_IN`）。
- `SelfmadeEntry.vue`：`onMounted` 支持 `route.query.docNo` 直接 `load(docNo)`（供上面的链接跳转）。
- 主批次联动：self 变体下 watch `主批次` → `物料批次 = 主批次`（空则清空；只影响 self）。
- 打开即带入：self + 可编辑 + 有「物料编码或物料名称」+ 表体为空 + 状态为草稿/空 → `onMounted` 静默调用 `carryFromReq({ silent: true })` 一次；`carryFromReq` 增加名称兜底：编码查不到时用 `物料名称` 作为查询键再试一次。
- 数量校验：新增纯函数模块 `frontend/src/core/qc/qcSelfInspQty.js`：

```js
// 返回 { ok: boolean, message: string }
export function validateSelfInspQty({ send, pass, fail }) { … }
```

规则：空值跳过；`pass < 0 || fail < 0` → 报错；`send != null && pass > send` → 「合格数量不能大于送检数量」；`send != null && pass + fail > send` → 「合格+不合格不能大于送检数量」。`QcInspRecSheet` 在 self 变体下 watch 三个数量，校验失败用 `ElMessage.warning` 提示（不静默改值）；后端仍会硬校验。

### 4.3 默认值

`frontend/src/core/panel/docDefaults.js`：
- `LOCKED_PERSON['QC_SELF_INSP_REC'] = '检验人'`
- `DOC_DEFAULTS['QC_SELF_INSP_REC'] = [['文件编码','YJ-QR-96'], ['检验依据','YJ-Q-30'], ['表单审核人','冯敏'], ['检验日期','@today']]`

### 4.4 多语言

`frontend/src/i18n/locales/en.js`（biz）：新增 UI 文案的 en 译名（`检验数据记录（自制）`、`制程记录`、`入库单号`、`合格数量不能大于送检数量`、`合格+不合格不能大于送检数量` 等；已存在的键不要重复）。所有模板新文案必须 `{{ tt('…') }}`。

### 4.5 测试

- 新增 `frontend/src/core/qc/qcSelfInsp.test.js`：断言 head rows（5 行 × 2 对、物料批次/文件编码/检验依据 locked）、`validateSelfInspQty` 规则、menus 里有 `QC_SELF_INSP_REC` 且紧跟 `QC_INSP_REC`、`QcInspRecSheet` 含 variant 分支。
- 现有 `qcInspRecColumns.test.js` / `qcInspReqCarry.test.js` / `qcInspRecMaterial.test.js` 必须继续通过（incoming 行为零变化）。

## 5. 环境与命令

- JDK 25：`C:\Users\vigna\.jdks\ms-25.0.4\bin\java.exe`（PATH 上的 java 是 1.8，不能用）
- DB：`jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES;encrypt=false;trustServerCertificate=true`，user `yinjia`，pass `Yinjia@2026`
- 迁移：`cd tools; $env:YINJIA_SQL_PASS='Yinjia@2026'; & 'C:\Users\vigna\.jdks\ms-25.0.4\bin\java.exe' -Dstdout.encoding=UTF-8 -cp lib/mssql-jdbc.jar DbSync.java run migrate-selfmade-insp-rec-20261204.sql`；测试库加 `$env:YINJIA_SQL_DB='HSDZ_MES_TEST'`
- 查询：`SqlRunner.java <url> yinjia "Yinjia@2026" <file.sql>`（每条 SELECT 最多显示 50 行）
- 后端编译：`$env:JAVA_HOME='C:\Users\vigna\.jdks\ms-25.0.4'; $env:YINJIA_M2_REPO='D:\workspace\yinjia\.m2-repo'; & tools\apache-maven-3.9.9\bin\mvn.cmd -q -s tools\settings.xml -f backend\pom.xml -DskipTests compile`
- 前端测试：`cd frontend; node --test`（或指定测试文件）
- 控制台 UTF-8：`chcp 65001; [Console]::OutputEncoding = [Text.Encoding]::UTF8`

## 6. 分工与边界

| 工作流 | 写作用域 | 禁止 |
|---|---|---|
| DB | `tools/migrate-selfmade-insp-rec-20261204.sql`、`tools/db-migrations.txt`、`tools/db-inuse-tables.txt`、`docs/development/数据库表清单.md` | 改业务表数据；改代码 |
| 后端 | `backend/src/main/java/com/yinjia/mes/service/SelfmadeInspService.java`、`ButtonService.java`、`controller/PxController.java` | 改 DB 脚本/前端；重启 8090 |
| 前端 | `frontend/src/core/views/PanelxList.vue`、`QcInspRecSheet.vue`、`frontend/src/core/qc/qcInspRecColumns.js`、`qcSelfInspQty.js`、`qcSelfInsp.test.js`、`frontend/src/core/panel/docDefaults.js`、`frontend/src/business/menus.js`、`frontend/src/i18n/locales/en.js`、`frontend/src/views/rd/SelfmadeEntry.vue` | 改后端/tools；同步 dist 到 backend/static |

- 都不许 `git commit` / `git push`（由 lead 统一提交）。
- 都不许重启 8090 / 5173。
- 完成后报告：改了哪些文件、跑了哪些命令与结果、未完成/风险点。

## 7. 验收清单（lead 集成时执行）

1. 两账套迁移成功；`QC_SELF_INSP_REC` 面板/字段/权限/译名齐全；`qc_bhz.检验数据记录单号` 存在。
2. 前端 `node --test` 全绿；`npm run build` 通过。
3. 后端 `mvn -DskipTests compile` 通过。
4. 保存一张自制料录入单 → 自动出现 1 张 `ZZJY-…` 记录（主批次一张），备注有子批次汇总；生成失败不影响录入（人工制造异常验证）。
5. 记录打开自动带入 BK 检验项；数量校验拦得住；审批通过 → 1 张 `FI-…` 草稿（业务类型=其他入库、入库类别=自制加工入库、批号=主批次、实收数量=合格数量、备注带来源）；重复审批不出第二张。
6. 检验结论=不合格 → 1 张 `BHZ-…` 草稿；弃审两边草稿作废。
7. 来料链路回归：`QC_INSP_REC` 行为零变化（带入/不合格处理单/入库）。
8. 切英语走查新面板无中文漏译。
