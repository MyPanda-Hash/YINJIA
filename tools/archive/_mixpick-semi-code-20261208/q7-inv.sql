SET NOCOUNT ON;
PRINT '--- A. 存货档案 B-34-04 / B-34-04**TB ---';
SELECT 存货编码, 存货名称, 规格型号, 计量单位, 存货类别, 状态 FROM dbo.bs_inv WHERE 存货编码 LIKE N'B-34-04%' ORDER BY 存货编码;
GO
PRINT '--- B. bs_inv 列 ---';
SELECT c.name FROM sys.columns c WHERE c.object_id = OBJECT_ID('dbo.bs_inv') ORDER BY c.column_id;
GO
PRINT '--- C. 所有 **TB 存货数量 ---';
SELECT COUNT(*) AS TB存货数 FROM dbo.bs_inv WHERE 存货编码 LIKE N'%**TB%';
GO
PRINT '--- D. B-34-04 相关 BOM(全部工序) ---';
SELECT 单据编号, 产品编码, 工序, 版本号, 默认BOM, 状态, asp_cancel FROM dbo.bs_asm_bom WHERE 产品编码 LIKE N'B-34-04%' OR 子件编码 LIKE N'B-34-04%';
GO
PRINT '--- E. 烧结工艺清单里 B-34-04 ---';
SELECT TOP 20 单据编号, 产品编号, 产品名称, 版本号, 状态 FROM dbo.rd_mold_proc_head WHERE 产品编号 LIKE N'B-34-04%';
