# 供应商打印不允许超送(2026-12-22)验证

用户口径:「供应商打印不能设置超送,必须等于订单数量,赠品保留。」

## 后端探针(HSDZ_MES_TEST,事务回滚,无残留)

`NoOverRatioProbe.java` 不启 Spring,真实 `SupplierPortalService` / `PuPrintService` / `PuLabelService` 跑:

- 旧参数/账号覆盖被写成 `0.5` 时,`globalPrintOverRatio()` / `printOverRatioOf()` / `currentPrintOverRatio()` 仍为 **0**;
- 送货单(无金额)额度 `超送比例=0`、`限额=true`,剩余可打 = 订单数量 − 已送 + 已退回 − 已打印;
- 多打 1 被拒("不允许超送");上限内打印成功且 **赠品数量 2 原样落库、不影响额度**;
- 材料码弹窗 `overRatio=0` / `限额=true`,超量被拒;
- 全局默认保存传 `overRatio=0.5` 被忽略,回 0 且库里旧参数写回 `0`。

实测 **PASS=13 FAIL=0**(2026-12-22,`HSDZ_MES_TEST`,事务 rollback)。

> 环境备注:测试库此前缺 `bd_pu_print.送货日期/送货地址`(2026-12-16 的 `migrate-pu-delivery-header-20261216.sql` 在测试库未执行),
> 首次跑探针在「上限内打印」INSERT 报列无效;对测试库补跑该已有迁移后通过(正式库本来就有这两列)。

复用命令(仓库根,先 `mvn -q -DskipTests compile` 与生成 `backend/target/cp.txt`):

```powershell
$cp = 'backend\target\classes;' + ((Get-Content backend/target/cp.txt -Raw).Trim())
& "$env:JAVA_HOME\bin\javac.exe" -parameters -encoding UTF-8 -cp $cp -d tools/archive/_supplier-print-no-over-20261222/out tools/archive/_supplier-print-no-over-20261222/NoOverRatioProbe.java
& "$env:JAVA_HOME\bin\java.exe" '-Dstdout.encoding=UTF-8' -cp "tools/archive/_supplier-print-no-over-20261222/out;$cp" com.yinjia.mes.service.NoOverRatioProbe HSDZ_MES_TEST
```

## ego 本地界面走查(8090,YJ_TEST 测试库,admin)

`ego/round-01..06.mjs` + 截图:

- `round-02-supplier-account.png`:供应商权限配置页默认配置只有日期范围,无「最高超额比例」输入;
  账号表无「最高超额比例」列;页面显示新口径说明「供应商打印不允许超送…赠品数量照常填写」;
- `round-04-delivery-note-dialog.png`:采购订单 `PO-2026-11-0012`(订单数量 100 / 已送 100 / 已打印 0)
  打开「打印订单无金额」:提示「送货单打印数量不能超过订单数量(不超送,赠品数量照常填写)」,
  **剩余可打 0**(按旧 20% 应为 20),默认本次打印数量 0.00;**赠品数量列仍在**;
- `round-05-material-label-dialog.png`:材料码弹窗提示「打印上限 = 订单数量 − 已送 + 已退回 − 已打印未生单
  (不允许超送…)」,**不再显示最高超额比例**。

验证过程只打开弹窗读取控件值/文案,未点「确定并打印」,未产生业务单据。
