# 服务器部署缺口审计(2026-12-15)

> 触发:现场「采购订单 → 生单」报 `error 208 对象名 'yj_batch_no_seq' 无效`(已按部署台账 #131 补跑修复)。
> 用户追问「是否还有别的部署缺失」⇒ 本目录是该问的取证与复跑脚本。

## 一、结论(按严重度)

| # | 缺口 | 证据 | 现场表现 | 处置 |
|---|---|---|---|---|
| 1 | `tools/migrate-qc-insp-skip-audit-20261209.sql` **服务器两账套从未执行** | 服务器 `yj_schema_log` 无该条;`qc_insp_detail` 缺 `不合格率`/`是否全部入库`,`bl_purchase_in` 缺 `不合格率`;`yj_field` 缺 3 个字段;`yj_translation` 缺 `不合格率`/`是否全部入库` 各 9 语言(本地各 9 条) | 点「跳检审核」直接 500(列名 `是否全部入库` 无效,该 UPDATE 无列守卫);界面没有「不合格率 / 是否全部入库」两列;采购入库单也没有「不合格率」 | **补跑该脚本**(两账套) |
| 2 | 部署的 jar/前端停在 `e13a9b24b`(#130),之后 3 个提交未上线 | `git log e13a9b24b..HEAD`:`3d2506da1` 打印加固 / `f019151b8` 打印纸型可调 / `f6bf72db9` 历史送货单选单 | 现场用的仍是旧打印版式(纸型不可调、@page 未钉) | 推送后 `deploy_src.py --ref <已推送 SHA>` |
| 3 | `migrate-org-from-server-20261111.sql` 从未记账 | — | 无 | **不要跑**:该脚本是开发机专用(把服务器备份的组织表整表 DELETE+重灌进本机,含口令/账号),在服务器跑无意义且有风险 |

以下确认**不是**缺口(避免误补):

- `LINE_CAP` / `bs_line_capacity`、`QC_CUT_INSP` / `QC_FIN_SPEC` / `QC_MOLD_INSP` 三组表+面板:**本地残留、服务器已下架**(`migrate-schedule-board.sql`、`migrate-prod-line-archive.sql`、`migrate-drop-qc-mold-cut-finspec-20261016.sql` 已执行)⇒ 服务器"缺"是对的。
- `bd_sale_out.开票状态/发货人2/审核人2/部门2`、`bl_sale_out.仓位名称/折扣金额2`:本地用 `tools/archive/_q20.sql`(不在迁移链)**一次性改名**得到的中文列,服务器仍用英文原名(`ivc_status ` / `发货人_dispatcher_linkman` / `仓库名称_sp_name` / `折扣金额_dis_amount`)。服务器数据就存在旧列里(实测 `bl_sale_out` 13864 行,旧列有值 986)。`deploy/sync-core.mjs` 写库前有物理列白名单 ⇒ 同步不会 500,只是那几个键被静默丢弃。**别拿本地当基准去补**。
- `v_manu_schedule` 的列差异:服务器那份**比本地新**(有 成型计划/混料计划/组装计划…),本地是旧定义。
- 旧 legacy 对象(`VIEW_*` / `View_*` / `dm_*` / `s_*` / `order_*` / `Porder` / `mate` 等 78 个):本地做过清理、服务器还在,属"服务器更像老账套",不影响新代码。

## 二、审计方法(可复跑)

1. **迁移记账比对**(最硬):`yj_schema_log` 存 `script_name + content_hash`,与 `tools/db-migrations.txt` 逐条比字节哈希。
   注意 **换行符归一**:服务器当年跑的是 LF,本地 git checkout 成 CRLF ⇒ 不做归一会有 670 条假"内容不同"。
2. **对象/列/字段三级 diff**:服务器 ↔ 开发机(两账套各一遍):`sys.objects`、`sys.columns`、`yj_panel`、`yj_field`。
3. **代码引用核对**:按上面 diff 得到"服务器缺什么",再回到后端代码确认是硬写(会 500)还是有列守卫(`hasColumn`/`COL_LENGTH`)。
4. 结果快照:`chain-vs-log.txt`(第 1 步原始输出)、`server-missing.txt`(第 2 步过滤后的清单)。

## 三、本轮核对结果(20261215)

- 迁移链 **923** 条 vs 服务器 `yj_schema_log` **953** 行(服务器有链外脚本):
  - 一致(含换行符归一口径)**870** 条;
  - **未记账 5** 条:`migrate-org-from-server-20261111`(有意不跑)、`migrate-batch-no-item-seq-20261215`(本轮已补,见台账 #131)、`migrate-qc-insp-skip-audit-20261209`(**本轮真缺口**)、`migrate-pu-print-merge-batch-20261215` + `-backfill`(2026-12-15 手工跑过、未记账,幂等);
  - **字节不同 48** 条:全部是 2026-11-10~11-16 那批"落地后又改过内容"的脚本(**本地改过、服务器没重跑**)。逐列核对后,这些脚本的 schema 效果在服务器上**都在**(服务器没有对应缺列),属于注释/顺序/文案级改动 ⇒ **不建议整批重放**(§2.5 的教训:重放历史脚本会把四单字段盖回上一代)。
- 服务器缺列(排除 legacy/视图/备份表)**209** 项,其中真缺口只有 3 列(`qc_insp_detail.不合格率`、`qc_insp_detail.是否全部入库`、`bl_purchase_in.不合格率`),其余全是下架面板(`qc_cut_insp_*`/`qc_fin_spec_*`/`qc_mold_insp_*`/`bs_line_capacity`)的本地残留。

## 四、复跑

```powershell
# 需要能直连服务器 1433(服务器未开放 WinRM 时的唯一通道)
powershell -ExecutionPolicy Bypass -File tools/archive/_deploy-gap-audit-20261215/AuditMigrationChain.ps1 -SqlHost 36.140.66.163 -Db HSDZ_MES
```

---

## 五、本轮处置结果(2026-12-15)

| 缺口 | 结果 |
|---|---|
| #1 `migrate-qc-insp-skip-audit-20261209.sql` | ✅ **已补跑**(服务器两账套)。正式库回填 `不合格率` 43/83 检验行、24/1467 入库行;测试库 21/35、3/1220;两库复核:新列 3、字段 3、译名 18 全齐 |
| #2 jar/前端落后 3 个提交 | ❌ **未能部署**:`git push` 成功(`035cac908`),但本机 `deploy_src.py --check` 连续 25 次 `WinRM 502`(5985 通、8090 通、1433 通)⇒ 需换能连 5985 的通道 |
| #3 开发机专用 org 脚本 | ✅ 按计划不跑 |

**并发提醒**:探测期间(服务器 `applied_at` 2026-12-09 15:17)另一条工作线在服务器两库跑了 DbSync,新增 10 条记账,
其中 6 个脚本(`migrate-{mix-batch-no,plang-replenish-cols,wol-replenish-perm,plang-ja-guard-replenish,selfmade-qty,drop-mix-max-weight}-20261209`)
**本仓库没有**。⇒ 下次部署前先核 `yj_schema_log` 与 `tools/db-migrations.txt` 的差集,别默认"服务器只跟 main";
也**不要**在服务器跑 `DbSync sync`(会重放 49 条字节不同的历史脚本,四单基线风险),补记账只用 `DbSync baseline`。

`deploy/` 目录 = 本轮 WinRM 探测脚本与日志(25 次全 502 的原始输出)。
