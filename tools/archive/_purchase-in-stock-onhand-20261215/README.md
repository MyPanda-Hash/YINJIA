# 采购入库单生单现存量(方案 A)只读验证探针

- 时间:2026-12-15
- 目的:验证 `StockOnHandService.fillGeneratedOnHand` 对 `kucun.yl` 的汇总口径
  (物料+仓库 / 无仓库取全仓合计 / 名称→编码 / 非采购入库单不改 / 查不到物料=0)。
- **只读**:只对 `kucun`、`bs_wh` 做 SELECT,不写任何表;不连金蝶。

运行(在仓库根):

```powershell
$cp = "backend\target\classes;" + (Get-Content backend\target\cp.txt -Raw).Trim()
javac -encoding UTF-8 -cp $cp -d tools\archive\_purchase-in-stock-onhand-20261215 `
  tools\archive\_purchase-in-stock-onhand-20261215\StockOnHandProbe.java
java '-Dfile.encoding=UTF-8' -cp "tools\archive\_purchase-in-stock-onhand-20261215;$cp" `
  StockOnHandProbe deploy\config.json
```

`backend\target\cp.txt` 可用
`tools\apache-maven-3.9.9\bin\mvn.cmd -q -DskipTests dependency:build-classpath "-Dmdep.outputFile=target\cp.txt"` 生成。

2026-12-15 本地 `HSDZ_MES` 跑出的结果(摘):

```
物料=YJ-SX-001-1 期望该仓(恒亿仓)=98.0 期望全仓=98.0
  {存货编码=YJ-SX-001-1, 仓库=恒亿仓, 现存量=98.0} -> 现存量=98.0
  {存货编码=YJ-SX-001-1, 仓库=恒亿仓, 仓库编码=YCL-01, 现存量=98.0} -> 现存量=98.0
  {存货编码=YJ-SX-001-1, 现存量=98.0} -> 现存量=98.0
  {存货编码=不存在的物料, 仓库=恒亿仓, 现存量=0.0} -> 现存量=0.0
非采购入库单保持原值: 777
```
