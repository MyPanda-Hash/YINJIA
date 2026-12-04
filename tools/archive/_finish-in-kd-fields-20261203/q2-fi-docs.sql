-- 只读:F I 单( MES 自建 )到底长什么样
SELECT TOP 40 单据编号, 单据日期, 业务类型, 加工单号, 批次号, 工单行号, 仓库, 部门, 经手人, 单据状态,
       asp_cancel, 创建人, CONVERT(varchar(19),创建时间,120) AS 创建时间,
       是否已转ERP, ERP单号, 备注
FROM bd_finish_in WHERE 单据编号 LIKE 'FI-%'
ORDER BY 创建时间 DESC;
GO
SELECT LEFT(单据编号,10) AS 月份, 单据状态, asp_cancel, COUNT(*) AS 张数
FROM bd_finish_in WHERE 单据编号 LIKE 'FI-%'
GROUP BY LEFT(单据编号,10), 单据状态, asp_cancel ORDER BY 月份;
GO
SELECT TOP 20 单据编号, 序号, 产品编码, 实收数量, 批号, 仓库 FROM bl_finish_in
WHERE 单据编号 IN (SELECT TOP 5 单据编号 FROM bd_finish_in WHERE 单据编号 LIKE 'FI-%' ORDER BY 创建时间 DESC)
ORDER BY 单据编号, 序号;
GO
SELECT LEFT(创建人,20) AS 创建人, COUNT(*) AS 张数 FROM bd_finish_in WHERE 单据编号 LIKE 'FI-%' GROUP BY 创建人;
