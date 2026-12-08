SET NOCOUNT ON;
PRINT '--- A. 存货档案 B-34-04* ---';
SELECT 存货编码, 存货名称, 规格型号, 计量单位, 所属类别, 商品类型, 是否为子件, 是否为组件, 停用, 状态, asp_cancel
FROM dbo.bs_inv WHERE 存货编码 LIKE N'B-34-04%' ORDER BY 存货编码;
GO
PRINT '--- B. 商品类型分布 ---';
SELECT 商品类型, COUNT(*) AS 数量 FROM dbo.bs_inv GROUP BY 商品类型 ORDER BY 数量 DESC;
GO
PRINT '--- C. **TB 存货样本 ---';
SELECT TOP 10 存货编码, 存货名称, 商品类型 FROM dbo.bs_inv WHERE 存货编码 LIKE N'%**TB%' ORDER BY 存货编码;
GO
PRINT '--- D. **TB 存货数 ---';
SELECT COUNT(*) AS TB存货数 FROM dbo.bs_inv WHERE 存货编码 LIKE N'%**TB%';
GO
PRINT '--- E. 烧结工艺清单 B-34-04 ---';
SELECT TOP 10 单据编号, 产品编号, 产品名称, 版本号 FROM dbo.rd_mold_proc_head WHERE 产品编号 LIKE N'B-34-04%';
GO
PRINT '--- F. B-34-04 的结转/库存(kucun 列名)---';
SELECT c.name FROM sys.columns c WHERE c.object_id = OBJECT_ID('dbo.kucun') ORDER BY c.column_id;
