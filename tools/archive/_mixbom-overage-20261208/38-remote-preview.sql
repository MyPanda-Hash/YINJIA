SET NOCOUNT ON;
SELECT b.单据编号,b.行序,b.物料编号,b.添加比例,b.单支含量g AS 旧单支含量,
       CONVERT(nvarchar(50), CAST(CAST(ROUND(p.pour * r.ratio, 2) AS decimal(18,2)) AS nvarchar(50))) AS 新单支含量,
       h.理论最高灌料重量g
  FROM dbo.bs_mix_bom b
  JOIN dbo.rd_mold_proc_head h ON h.单据编号 = b.来源单号 AND ISNULL(h.asp_cancel,N'N') <> 'Y'
  CROSS APPLY (SELECT TRY_CAST(REPLACE(h.理论最高灌料重量g,N' ',N'') AS decimal(18,4)) AS pour) p
  CROSS APPLY (SELECT CASE WHEN CHARINDEX(N'%', b.添加比例) > 0
                            THEN TRY_CAST(REPLACE(REPLACE(b.添加比例,N'%',N''),N' ',N'') AS decimal(18,6)) / 100.0
                            WHEN TRY_CAST(REPLACE(b.添加比例,N' ',N'') AS decimal(18,6)) > 1
                            THEN TRY_CAST(REPLACE(b.添加比例,N' ',N'') AS decimal(18,6)) / 100.0
                            ELSE TRY_CAST(REPLACE(b.添加比例,N' ',N'') AS decimal(18,6)) END AS ratio) r
 WHERE b.单据编号 = N'MIX-2026-12-0004'
 ORDER BY b.行序;
GO
