SET NOCOUNT ON;
PRINT '--- A. A-48-41 / C-23-11 / B-34-04 的组装物料清单 ---';
SELECT 单据编号, 产品编码, 工序, 版本号, 默认BOM, 状态, 来源, 子件编码, 子件名称, 计量单位, 标准用量
FROM dbo.bs_asm_bom
WHERE 产品编码 IN (N'A-48-41', N'C-23-11', N'B-34-04')
ORDER BY 产品编码, 单据编号 DESC, 行序;
GO
PRINT '--- B. 这三个产品的 **TB 存货 ---';
SELECT 存货编码, 存货名称, 规格型号, 计量单位, 所属类别, 停用, 状态
FROM dbo.bs_inv WHERE 存货编码 IN (N'B-34-04**TB', N'A-48-41**TB', N'C-23-11**TB')
ORDER BY 存货编码;
GO
PRINT '--- C. 这三个产品有无混料物料清单 ---';
SELECT 单据编号, 产品编号, 烧结类型, 版本号, COUNT(*) AS 行数
FROM dbo.bs_mix_bom WHERE 产品编号 IN (N'A-48-41', N'C-23-11', N'B-34-04', N'A-48-41**TB', N'C-23-11**TB', N'B-34-04**TB')
GROUP BY 单据编号, 产品编号, 烧结类型, 版本号;
