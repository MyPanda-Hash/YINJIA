# 历史送货单「补打送货单」只读/回滚探针 — 2026-12-26

口径文档:`docs/development/历史送货单-补打送货单-20261226.md`

`ProbeReprint.java` 连接本机 SQL Server,实例化 `PuPrintService`,
在 `TransactionTemplate` 事务内对已有「无金额」送送单调用
`reprintDeliveryNote(docNos, "probe", 2, null)`,检查:

- 返回 `打印版式=无金额`、`单据编号s`、行带 `来源订单号`、`本次份数=2`;
- 组内 `bd_pu_print.打印次数` 在事务内 `1 → 3`;
- 事务强制 rollback 后 `打印次数` 恢复原值(无残留)。

实测(本机 `HSDZ_MES`,`MP-T26121599`):全部通过,回滚后 `打印次数=1`。

```powershell
$cp = "_scratch/classes;backend/target/classes;" + (Get-Content backend/target/cp.txt -Raw).Trim()
javac -parameters -encoding UTF-8 -cp $cp -d _scratch/classes tools/archive/_delivery-note-reprint-20261226/ProbeReprint.java
java "-Dstdout.encoding=UTF-8" -cp $cp ProbeReprint
```
