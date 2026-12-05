SET NOCOUNT ON;
SELECT 'PI_分组' t, ISNULL(NULLIF(LTRIM(RTRIM(ISNULL(是否来料检验,N''))),N''),N'(空)') AS 检验,
       COUNT(*) AS 行数,
       SUM(CASE WHEN NULLIF(LTRIM(RTRIM(ISNULL(仓库,N''))),N'') IS NULL THEN 1 ELSE 0 END) AS 仓库空,
       SUM(CASE WHEN NULLIF(LTRIM(RTRIM(ISNULL(仓位编码,N''))),N'') IS NOT NULL THEN 1 ELSE 0 END) AS 仓位有值
FROM bl_purchase_in GROUP BY 是否来料检验 ORDER BY 行数 DESC;
SELECT 'PI空仓库单据' t, 单据编号, 存货编码, ISNULL(是否来料检验,N'') 检验, ISNULL(仓位编码,N'') 仓位, ISNULL(批次号,N'') 批号
FROM bl_purchase_in WHERE NULLIF(LTRIM(RTRIM(ISNULL(仓库,N''))),N'') IS NULL ORDER BY 单据编号;
