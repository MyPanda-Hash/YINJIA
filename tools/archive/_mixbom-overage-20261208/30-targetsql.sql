SET NOCOUNT ON;
SELECT TOP 1 b.[单据编号] AS no, MAX(ISNULL(b.[超额数量], N'3')) AS overage
  FROM [bs_mix_bom] b
 WHERE b.[产品编号] = N'ZZ-MIX-OVERAGE-TEST' AND ISNULL(b.asp_cancel,'N') <> 'Y'
   AND NOT EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code = 'MIX_BOM' AND s.doc_no = b.[单据编号] AND s.canceled = 'Y')
 GROUP BY b.[单据编号]
 ORDER BY MAX(ISNULL(b.[版本号], N'')) DESC, b.[单据编号] DESC;
GO
