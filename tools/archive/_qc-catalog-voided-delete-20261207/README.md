# 待检验目录：挂靠单据已作废，目录行删不掉（2026-12-07）

用户报障原文：

> 这一行两张单据显示为已作废但是，这一行却无法删除，点击进去查看这两个单据也是提示单据已经作废不在这个单据列表中。

现场截图见本目录 `01`~`05`（按 2026-10-15 用户口径「截图不入库」，PNG 只在开发机本地保留，不提交）：

| 文件 | 内容 |
|---|---|
| `01-检验单-IJ-2026-11-0002-已作废.png` | 点开检验单：`单据状态 = 已作废` |
| `02-检验数据记录-JYSJ-2026-11-0011-已作废.png` | 点开检验数据记录：`单据状态 = 已作废` |
| `03-待检验目录-删不掉的那一行.png` | 那一行：`正在检验中`、`IJ-2026-11-0002` / `JYSJ-2026-11-0011` |
| `04` / `05-点名提示-作废单不进入列表-*.png` | 点 ↗ 跳单据后的提示：`该单据已作废,作废单不进入列表` |

## 根因（两层）

1. **作废不联动目录**：`ButtonService.voidDoc` 只写 `yj_doc_status.canceled='Y'`，
   `qc_insp` / `qc_insp_rec` 的 `asp_cancel` 仍是 `'N'`；`qc_catalog_detail` 的目录行没人清，
   一直停在「正在检验中」。
2. **删除守卫只看业务表**：`QcCatalogService.assertNoLinkedDocs` 用
   `qc_insp WHERE 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y'` 判“挂靠单据还在”
   ⇒ 已作废单据仍被当成活着，拒绝删除；而作废单不在列表里，没有第二次删除入口 ⇒ 死锁。

## 修复（代码 + 数据）

- `QcCatalogService.detachVoidedDoc()`：`voidDoc` 作废 **`QC_INSP` / `QC_INSP_REC`** 后，同事务检查
  目录行：**两张挂靠单据都作废（都不再活着）**才软删（只清未完成检验的行）。
  只删报告/只删检验单时另一张还活着，目录行保留，避免把“流程卡在检验”掩盖掉。
- `QcCatalogService.docAlive()`：判活 = 业务行在 **且** `yj_doc_status` 未作废；
  `assertNoLinkedDocs` 用它。
- **两单保持可分别删除**（用户口径）：不加“必须先删检验单才能删报告”的闸；
  最后一张也删掉时目录行自动清理（先删哪张都行）。
- `tools/migrate-qc-catalog-clean-voided-20261207.sql`：清理积压的
  「两张挂靠单据都已作废 + 待检验」目录行（本地两账套已执行，脚本打印 `DB_NAME()`）。
  两库 `yj_schema_log` 哈希与残留数取证：`migration-evidence.txt`。

详见 `docs/development/待检验目录-作废单据行删不掉-20261207.md`。

## 本地复现 / 回归步骤

前置：本机 SQL Server 有 `HSDZ_MES`，后端用新代码起在 8091（不要停 8090 上用户正在看的实例）：

```powershell
$env:JAVA_HOME='C:\Users\vigna\.jdks\ms-25.0.4'
mvn -f backend\pom.xml spring-boot:run "-Dspring-boot.run.arguments=--server.port=8091"
```

1. 造数：

```powershell
$java = Join-Path $env:JAVA_HOME 'bin\java.exe'
& $java '-Dstdout.encoding=UTF-8' '-cp' tools\lib\mssql-jdbc.jar' tools\SqlRunner.java `
  'jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES;encrypt=false;loginTimeout=10' `
  'yinjia' 'Yinjia@2026' 'tools\archive\_qc-catalog-voided-delete-20261207\repro-setup.sql'
```

2. 记下 `TEST-CATDEL-01` 的目录行 id（会打印），调删除记录按钮：

```powershell
powershell -ExecutionPolicy Bypass -File `
  tools\archive\_qc-catalog-voided-delete-20261207\call-catalog-delete.ps1 -CatalogRowId <id>
# 修复后应返回 {"code":200,...,"删除行数":1}
```

3. 作废联动：调 `QC_INSP` 的「删除」按钮（`buttonName=删除`，`formData.编号=TEST-IJ-CATDEL-02`），
   然后跑 `verify.sql`：B 行应为 `asp_cancel='Y'`。

4. 两单分别删除（两种顺序都要测）：

```powershell
# C1) 两张都活着,先删报告 03 → 成功;目录行保留,红叉 409;再删检验单 03 → 目录行自动 asp_cancel='Y'
# C2) 两张都活着,先删检验单 04 → 成功;目录行保留(报告还活着);再删报告 04 → 目录行自动 asp_cancel='Y'
# D) 报告 05 已作废、检验单 05 活着 → 目录行保留,点删除记录 409;
#    删检验单 05 → 目录行自动 asp_cancel='Y'
```

5. 清理：跑 `cleanup.sql`，四个残留计数应全为 0。

6. 迁移边界（可选）：跑 `migrate-test.sql` → 跑迁移脚本 → 跑 `migrate-test-verify.sql`；
   期望 MIG1（报告还活着）不清、MIG2（两张都作废）清掉。

本次实测结果：

| 场景 | 结果 |
|---|---|
| A 两张单都作废,点「删除记录」 | `删除行数=1`，目录行 `asp_cancel='Y'` |
| B 删检验单（无报告） | 目录行自动 `asp_cancel='Y'`（`asp_user2=admin`） |
| C1 先删报告、再删检验单 | 删报告成功、目录行保留；删检验单后目录行自动清理 |
| C2 先删检验单、再删报告 | 删检验单成功、目录行保留；删报告后目录行自动清理 |
| D 报告已作废、检验单活着 | 目录行保持，点删除记录 **409**；删检验单后自动清理 |
| 清理脚本 | 两账套 `[OK]`，自检残留 0；MIG1 未清、MIG2 清掉；测试数据已全部删除 |

## 备注

- 点 ↗ 看到「作废单不进入列表」是 2026-11-24 已有的行为（`PanelxList.missingDocHint`），
  不是本次缺陷；本次不改变它。
- 生产现场积压的那一行由迁移脚本软删（`asp_user2='migration'`），部署跑迁移后即从目录消失；
  若暂不跑迁移，代码修复后手动点红叉也能删掉。
- **删目录行 ≠ 修流程**：现场那两张单都已作废，这批的来料流程本来就停在「检验」；
  删目录行只是清掉待检验清单上的死行。要让这批重新检验，只能在暂收单上重新生单
  （检验单 + 报告会一起重建）。
- **两单可分别删除**：只删一张不会被系统拦（用户口径），但来料流程可能停在「检验」，
  报告也没有重新生成入口；目录行会保留到**另一张也删掉**，最后一张作废时自动清理。
  要不要这么做由业务决定。
