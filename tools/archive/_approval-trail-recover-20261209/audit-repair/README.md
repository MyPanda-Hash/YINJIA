# 2026-12-09 · 整链重放到底改了什么（全量回溯）+ 一次性回正脚本

> 起因：用户「查一下还有什么掉了，一起回溯」。
> 方法：拿 **重放之前** 的备份（`pre-deploy-20261209-002120.bak` / 本机 12-08 13:17 副本）在还原库上
> **原样重放那 16 条脚本**（`tools/archive/.../repro`，与生产 13:32 的记账顺序一致），再把
> 「重放前 vs 重放后」做**多集比较**。这样列出来的就是重放本身造成的差集，不掺业务写入。
> 另一路：生产现状与同一份快照直接比（能通过 8090 API 看到的：面板数 174→175）。
> 结果与以下四类一一对应，**除这四类外没有第五类**（16 条脚本里没有其它 DELETE/DROP：
> 唯一的两处 `DELETE FROM yj_translation` 与 `migrate-approval-flow.sql` 的 DROP 表都已在下表内）。

## 一、完整清单：重放改了什么

| # | 对象 | 变化 | 影响 | 处置 |
|---|---|---|---|---|
| 1 | `yj_form_approval` | **整表 DROP 重建**，9 列 / 0 行 | 审批留痕全丢 + `self_audit` 列缺失 ⇒ 所有审批动作 207 | ✅ 已修（台账 #135/#136/#137：补列；留痕先回灌 7035 行、再用服务器 00:21 全备补 86 行 ⇒ 7127 行） |
| 2 | `yj_user.role_id` | 54 个非管理员账号被刷成 2（普通用户） | 所有人变成「普通用户」，菜单/权限全变 | ✅ 已修（台账 #138：按 12-08 快照逐账号恢复，0 处不一致） |
| 3 | `yj_translation` | **`DELETE FROM yj_translation;` 后只重灌 9 月基线**：8214 → 1194 行（en 2320→482、ja 873→89、ko 695→89、es/fr/th 656→89、de/ru 653→89、vi 665→89、**zh-TW 387→0**） | 切英语/日语等大量词条变回中文或机翻；繁体中文本全没；此前人工校对过的译名全部作废 | ⏳ 待回正（本目录脚本 §1） |
| 4 | `yj_panel` | 15 个面板的 `category` / `detail_key` / `module_group` 被改回老口径：`CGD`/`KHDD`→订单管理、`GFDA`/`KHDA`/`ZDGL`→基础资料、`WLBOM`→生产管理、`STOCK_STATUS`→仓库管理、`WHLOC.detail_key locations→whloc`、`SAMPLE_REG`/`RD_EXTRA_REC_FILE`/`PROD_MOLD`/`QC_INSP_REQ`/`QC_OQC_ITEMMAP`/`FIELDMGR`/`ERPLG` 的 `category→基础档案` + `detail_key→*` | 左栏/权限页分组、档案面板的页签键（`detail_key`）与显示归类变了；`panel_name_en` **没变** | ⏳ 待回正（§2） |
| 4b | `yj_panel` | 多出 1 个 demo 面板 **`BOM`（物料清单，line_table=bs_bom，detail_key=children，module=基础设置）** | 多一个空白面板（面板总数 174→175） | ⏳ 删（§4.2） |
| 5 | `yj_field` | 18 个字段的 `place` 从 `query,detail` 被改成 `detail`（客户 `KHDA` 6、供应商 `GFDA` 6、数据字典 `ZDGL` 6） | 这 3 个档案面板的「查询列」没了（列表不显示这几列） | ⏳ 回正（§3） |
| 5b | `yj_field` | 多出 **24 个 demo 字段**：`BOM` 17、`EMP` 5（业务员/证件类型/职务/职称/办公电话）、`ROUTE` 1（生产车间）、`UOM` 1（主单位） | 面板里冒出不属于业务的字段 | ⏳ 删（§4.1） |

**没有变化的**（同样按多集比较逐项确认过，可直接排除）：
`yj_role` / `yj_role_panel`（23 个角色、2095 行授权原样）、`yj_dept`、`yj_user`（除 role_id 外
`is_admin`/`dept_id`/`enabled` 未变）、`yj_doc_status`（`pending` 分布重放前后一致）、
`yj_locale`（10 种语言仍在）、`yj_field` 的 `visible`/`alias`/`ref_*`/`dict_sql`、
各面板的 `panel_name_en`、`yj_panel.config` 缓存、业务单据表（16 条脚本一条都没删业务数据）。

## 二、回正脚本（幂等，可重复跑）

`repair-replay-damage-20261209.sql`

1. **§0** 若源库 `HSDZ_MES_REC_AUDIT` 不存在，自动从
   `C:\yinjia\backup\pre-deploy-20261209-002120.bak` 还原（可用脚本顶部 `@BAK` 改路径）。
2. **§1 词条**：按 `(scope, ref_key, locale)` 从源库回灌 —— 缺的补、被改回基线值的改回来
   （保留 13:32 之后新产生的机翻缓存行，因为源库里没有它们）。
3. **§2 面板**：15 个面板的 `category`/`detail_key`/`module_group` 按源库回正。
4. **§3 字段**：5 个遗留档案面板里 `place='detail'` 而源库是 `query,detail` 的，改回。
5. **§4 删 demo**：`BOM` 面板、24 个 demo 字段 —— **只删「源库里没有 + 指纹对得上」的**，
   绝不按名字乱删。
6. **§5 自检**：输出「词条总行数 / 备份里还缺的词条键 / place 仍不一致数 / BOM 是否还在」，
   四态应为 `0 / 0 / 0 / 0`（词条总行数是正向的，应与源库相当或略多）。

### 怎么跑

- **服务器本机（推荐）**：把本目录整个拷到服务器，右键以管理员身份运行 `run-on-server.bat`
  （默认 `HSDZ_MES`；要给测试账套跑就 `run-on-server.bat HSDZ_MES_TEST`），
  把输出的 `[1]~[5]` 五行发回，台账要记。
  收尾：`sqlcmd -S localhost -E -Q "DROP DATABASE HSDZ_MES_REC_AUDIT"`。
- **我在本机跑**：需要服务器 1433 或 5985 通（当前 17:5x 起这两个端口一直超时，只有 8090 通）。

### 本机已演练过（同一份备份，先还原→重放 16 条→再回正）

| 项 | 重放后 | 回正后 | 源库（重放前） |
|---|---|---|---|
| 面板 | 175 | **174** | 174 |
| 字段 | 5824 | **5800** | 5800 |
| 词条 | 1194 | **8230**（源 8214 + 之后新增 16 条机翻缓存） | 8214 |
| 字段多集差异 | 42 新增 / 18 变化 | **0** | — |
| 剩下唯一差异 | — | `STOCK_STATUS.panel_name_en`（后加的英文名，属正常） | — |

## 三、还没法确认的（需要 1433/5985）

- 生产库此刻真实的 `yj_translation` 行数（脚本 §5 会打出来）——但两条 `DELETE` 脚本 13:32 确实记账在案，
  且本机重放复现了同样的删除，所以「生产词条已被清成基线」是确定的。
- 全库表行数级比对（业务表有没有被别的脚本动）——本机重放已证明这 16 条不动业务表，
  若要再做一次全量行数比对，`recover-tools/DumpBaseline.java` 已能导出 293 张表的行数基线。
