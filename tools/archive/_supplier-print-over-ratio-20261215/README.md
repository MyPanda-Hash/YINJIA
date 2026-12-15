# 供应商打印最高超额比例(2026-12-15)验证探针

用户口径:「供应商采购订单打印送货单和材料码(在供应商权限配置里面设置)只能超额打20%」。

`OverRatioProbe.java` 不启 Spring,在 `HSDZ_MES_TEST` 上手动开事务 + 真实 Service 对象跑,
最后 `rollback`(测试库不留数据)。覆盖:

1. 比例真源:供应商账号默认 20%;全局默认 20%;账号覆盖 10%;全局改 30%;
2. 送货单(无金额)供应商限额:超量拒绝(订单 5000 × 1.2 = 6000,6001 拒)、限额内成功、
   已打印量计入下一次剩余可打;
3. 材料码:弹窗/打印用供应商比例(超量 6001 拒、限额内成功);
4. 按历史送货单打材料码:超量拒绝、限额内成功、别人的送货单 403 拒绝;
5. 内部账号 `sessionSupplierPrintRatio=null`,送货单仍不限额。

实测:**PASS=22 FAIL=0**(2026-12-15,`HSDZ_MES_TEST`,事务回滚后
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

> 探针同时暴露并已修复:``PuLabelService.print` 的批次号撞号闸原来查 `HEAD_TABLE`(=`bd_pu_order`),
> 该表没有 `批次号` 列,真库一打材料码就报「列名 '批次号' 无效」;已改为查 `bd_pu_label`。
