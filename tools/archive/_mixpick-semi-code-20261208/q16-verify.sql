SET NOCOUNT ON;
PRINT '--- 混料清单 MIX-2026-12-0004 四行的存货单位 ---';
SELECT b.行序, b.物料编号, b.物料名称, b.单支含量g,
       ISNULL(i.存货名称,N'') AS 存货名称, ISNULL(i.计量单位,N'') AS 计量单位, ISNULL(i.规格型号,N'') AS 规格型号,
       ISNULL(i.asp_cancel,N'N') AS 作废, ISNULL(i.停用,0) AS 停用
FROM dbo.bs_mix_bom b
LEFT JOIN dbo.bs_inv i ON i.存货编码 = b.物料编号 AND ISNULL(i.asp_cancel,'N') <> 'Y'
WHERE b.单据编号 = N'MIX-2026-12-0004'
ORDER BY ISNULL(b.行序,999), b.id;
GO
PRINT '--- bs_asm_bom 子件编码列类型 ---';
SELECT c.name, t.name AS 类型, c.max_length
FROM sys.columns c JOIN sys.types t ON t.user_type_id = c.user_type_id
WHERE c.object_id = OBJECT_ID('dbo.bs_asm_bom') AND c.name IN (N'子件编码', N'产品编码', N'计量单位', N'子件名称');
GO
PRINT '--- 该产品的默认BOM排序结果(模拟 standardOf) ---';
SELECT TOP 1 b.单据编号, ISNULL(b.默认BOM,N'') AS 默认BOM, ISNULL(b.版本号,N'') AS 版本号
FROM dbo.bs_asm_bom b
WHERE b.产品编码 = N'B-34-04' AND b.工序 = N'组装' AND ISNULL(b.asp_cancel,'N') <> 'Y'
  AND ISNULL(b.状态,N'启用') <> N'停用'
  AND NOT EXISTS (SELECT 1 FROM dbo.yj_doc_status s WHERE s.panel_code='ASM_BOM' AND s.doc_no=b.单据编号 AND s.canceled='Y')
GROUP BY b.单据编号, b.版本号, b.默认BOM, b.来源
ORDER BY CASE WHEN ISNULL(b.默认BOM,N'') = N'是' THEN 0 ELSE 1 END, b.版本号 DESC, b.单据编号 DESC;
