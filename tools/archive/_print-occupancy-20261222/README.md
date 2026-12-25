# 打印送货单/材料码受生单占用限制 — 只读探针归档(2026-12-22)

口径文档:`docs/development/打印送货单与材料码受生单占用限制-20261222.md`

## 文件

- `ProbePrintGuard.java`:直连本机 SQL Server,实例化 `PuPrintService` / `PuLabelService`,
  打印 `quotas(订单,"无金额")` 与 `dialog(订单)` 的逐行
  `订单数量/已送/已打印/金蝶未入库/在途占用/可用数量/已完成/占用满/剩余可打`。
- `ActiveLinksProbe.java`:核对 `PU_ORDER → QC_RECV` ACTIVE 占用与暂收单是否已生成采购入库,
  用来确认「已送」与「在途占用」的重叠关系(避免双重扣减)。

## 只读实测结果(本机 HSDZ_MES)

| 订单 | 现象 |
|---|---|
| `YJ-20261023-05` | 12 行中 10 行金蝶未入库 ≤ 0 ⇒ `已完成=true、剩余可打=0`;第 2 行 5200/5200、第 8 行 780/780(旧逻辑按订单数量 7000/15000) |
| `YJ-20261111-06` | 第 3 行 `占用=150(PI-2026-12-0001)、可用=15850、剩余可打=15850`;第 8/9 行已完成归 0 |
| `YJ-20261110-03` | 已送满且被 `SL-2026-11-0002` 占用的 5 行:`占用满=true、已完成=true、剩余可打=0`;其余行按金蝶未入库封顶 |

`PuPrintService.quotas` 与 `PuLabelService.dialog` 两处逐行数值完全一致。

## 复跑

在仓库根目录(需 `backend/target/cp.txt` 与 `backend/target/classes` 已存在):

```powershell
$cp = "_scratch/classes;backend/target/classes;" + (Get-Content backend/target/cp.txt -Raw).Trim()
javac -parameters -encoding UTF-8 --release 25 -cp $cp -d _scratch/classes `
  backend/src/main/java/com/yinjia/mes/service/OrderLinePending.java `
  backend/src/main/java/com/yinjia/mes/service/PuPrintService.java `
  backend/src/main/java/com/yinjia/mes/service/PuLabelService.java `
  backend/src/main/java/com/yinjia/mes/service/SupplierPortalService.java
javac -parameters -encoding UTF-8 -cp $cp -d _scratch/classes tools/archive/_print-occupancy-20261222/ProbePrintGuard.java
java "-Dstdout.encoding=UTF-8" -cp $cp ProbePrintGuard
```

探针只读,不写业务数据;不造单、不清理。
