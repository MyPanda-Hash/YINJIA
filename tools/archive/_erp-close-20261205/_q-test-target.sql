SELECT TOP 12 h.单据编号, h.单据日期, h.供应商, l.行号, l.物料编码, l.数量, l.行未执行数量, l.行关闭状态, l.行入库状态
FROM dbo.bl_pu_order l JOIN dbo.bd_pu_order h ON h.单据编号 = l.单据编号
WHERE l.行关闭状态 = N'1' AND TRY_CAST(l.行未执行数量 AS FLOAT) > 0
  AND ISNULL(h.asp_cancel, N'N') <> N'Y'
ORDER BY h.单据日期 DESC
