SET NOCOUNT ON;

PRINT '--- A. 全部自引用行(子件编码 = 产品编码) ---';
SELECT d.产品编码, d.单据编号, d.行序, d.子件编码, d.子件名称, d.计量单位, d.标准用量
FROM dbo.bs_asm_bom d
WHERE d.工序 = N'组装' AND ISNULL(d.asp_cancel,'N') <> 'Y'
  AND UPPER(ISNULL(d.子件编码,N'')) = UPPER(ISNULL(d.产品编码,N''))
ORDER BY d.产品编码, d.单据编号 DESC, d.行序;
GO

PRINT '--- B. 混料物料清单全量 ---';
SELECT b.单据编号, b.产品编号, b.烧结类型, b.版本号, b.行序, b.物料编号, b.物料名称, b.单支含量g, b.asp_cancel
FROM dbo.bs_mix_bom b ORDER BY b.产品编号, b.单据编号, b.行序;
GO

PRINT '--- C. B-34-04 库存 ---';
SELECT 物料编码, 仓库, 批号, 现存量 FROM dbo.kucun WHERE 物料编码 = N'B-34-04';
GO

PRINT '--- D. wo_pick_doc 列 ---';
SELECT c.name FROM sys.columns c WHERE c.object_id = OBJECT_ID('dbo.wo_pick_doc') ORDER BY c.column_id;
GO

PRINT '--- E. GD-2026-12-0001 已开单 ---';
SELECT * FROM dbo.wo_pick_doc WHERE 工单号 = N'GD-2026-12-0001';
