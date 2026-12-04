-- 只读:三张单的行表是否有「换算系数/基本单位id/单位id」列 + 实际取值分布
SELECT 'bl_finish_in' AS 表, COUNT(*) AS 行,
  SUM(CASE WHEN ISNULL(换算系数,'')<>'' THEN 1 ELSE 0 END) AS 换算系数有值,
  SUM(CASE WHEN ISNULL(基本单位id,'')<>'' THEN 1 ELSE 0 END) AS 基本单位id有值,
  SUM(CASE WHEN ISNULL(换算系数,'')<>'' AND TRY_CONVERT(decimal(18,6),换算系数)<>1 THEN 1 ELSE 0 END) AS 系数非1
FROM bl_finish_in;
GO
SELECT 单据编号 LIKE 'CPRK-%' AS 是导入单, ISNULL(换算系数,'(空)') AS 换算系数, 计量单位, 基本单位名称, COUNT(*) AS 行数
FROM bl_finish_in GROUP BY 单据编号 LIKE 'CPRK-%', ISNULL(换算系数,'(空)'), 计量单位, 基本单位名称
ORDER BY 是导入单 DESC, 行数 DESC;
GO
SELECT TOP 8 单据编号, 序号, 产品编码, 计量单位, 基本单位名称, 基本单位id, 换算系数, 实收数量
FROM bl_finish_in WHERE 单据编号 LIKE 'FI-%' ORDER BY 单据编号 DESC;
GO
SELECT c.name AS 列名 FROM sys.columns c WHERE c.object_id=OBJECT_ID('dbo.bl_material_out') AND c.name IN (N'换算系数',N'基本单位id',N'单位id',N'基本单位名称');
GO
SELECT c.name AS 列名 FROM sys.columns c WHERE c.object_id=OBJECT_ID('dbo.bl_pick_ret') AND c.name IN (N'换算系数',N'基本单位id',N'单位id',N'基本单位名称');
