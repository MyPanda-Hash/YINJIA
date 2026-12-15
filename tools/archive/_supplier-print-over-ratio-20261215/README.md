# 供应商打印最高超额比例(2026-12-15)验证探针

用户口径:「供应商采购订单打印送货单和材料码(在供应商权限配置里面设置)只能超额打20%」。

`OverRatioProbe.java` 不启 Spring,在 `HSDZ_MES_TEST` 上手动开事务 + 真实 Service 对象跑,
最后 `rollback`(测试库不留数据)。覆盖:

1. 比例真源:供应商账号默认 20%;全局默认 20%;账号覆盖 10%;全局改 30%;
2. 送货单(无金额)限额:超量拒绝(订单 5000 × 1.2 = 6000,6001 拒)、限额内成功、
   已打印量计入下一次剩余可打;
3. 材料码:弹窗/打印用配置比例(超量 6001 拒、限额内成功);
4. 按历史送货单打材料码:超量拒绝、限额内成功、别人的送货单 403 拒绝;
5. **内部账号同样限额**:取全局默认 20%,送货单超量同样拒绝、材料码弹窗同样回 `限额=true`。

实测:**PASS=24 FAIL=0**(2026-12-15,`HSDZ_MES_TEST`,事务回滚后
`yj_supplier_account`/`bd_pu_print`/`bd_pu_label` 探针残留均为 0)。

复用命令(仓库根,先 `mvn -q -DskipTests compile` 与 `mvn dependency:build-classpath`):

```powershell
$env:JAVA_HOME='C:\Users\Lenovo\.jdks\temurin-25.0.4.1'
$javac = Join-Path $env:JAVA_HOME 'bin\javac.exe'
$deps = Get-Content '<deps.cp>' -Raw
$cp = 'backend\target\classes;' + $deps.Trim()
& $javac -parameters -encoding UTF-8 -cp $cp -d out tools\archive\_supplier-print-over-ratio-20261215\OverRatioProbe.java
& "$env:JAVA_HOME\bin\java.exe" -Dstdout.encoding=UTF-8 -cp "out;$cp" com.yinjia.mes.service.OverRatioProbe
```

> 探针同时暴露并已修复:`PuLabelService.print` 的批次号撞号闸原来查 `HEAD_TABLE`(=`bd_pu_order`),
> 该表没有 `批次号` 列,真库一打材料码就报「列名 '批次号' 无效」;已改为查 `bd_pu_label`。

## ego 本地界面截图(2026-12-15,8090,YJ_TEST 测试库,admin 内部账号)

`ego/round-01..07.mjs` + `ego/*.png`:

- `01-supplier-account-testdb.png`:测试账套「供应商权限配置」默认配置——最高超额比例 **20%**,
  说明文案含「所有账号打印送货单和材料码…」,账号表有「最高超额比例」列;
- `02-internal-delivery-note-dialog.png`:内部账号 admin 打开 `PO-2026-11-0012` 的「打印订单无金额」:
  提示「打印送货单最高可超额 20%，本次数量不能超过「可打印余量」」,订单数量 100 / 已送 100 /
  已打印 0 / 剩余可打 **20**,默认本次打印数量 **20.00**;
- `03-internal-over-limit-clamped.png`:把本次数量改成 25 后,提交前被夹回 **20.00**(DOM 读回 `20.00`);
- `04-internal-material-label-dialog.png`:内部账号打开「打印材料码」:显示「最高超额比例: 20%」,
  已打印 5、剩余可打 **15**、默认本次打印数量 **15.00**;
- 验证过程只打开弹窗并改输入框,未点确定打印,未写业务单据。
