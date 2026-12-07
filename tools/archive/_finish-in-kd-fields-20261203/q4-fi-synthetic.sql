-- 只读:核实 FI 单是否为脚本造数(创建时间是否成批一致 / 关联检验单是否存在 / 是否进过库存流水)
SELECT COUNT(DISTINCT CONVERT(varchar(19),创建时间,120)) AS 不同创建时刻,
       COUNT(*) AS FI张数,
       MIN(CONVERT(varchar(19),创建时间,120)) AS 最早,
       MAX(CONVERT(varchar(19),创建时间,120)) AS 最晚
FROM bd_finish_in WHERE 单据编号 LIKE 'FI-%';
GO
SELECT CONVERT(varchar(19),创建时间,120) AS 创建时刻, COUNT(*) AS 张数
FROM bd_finish_in WHERE 单据编号 LIKE 'FI-%' GROUP BY CONVERT(varchar(19),创建时间,120)
ORDER BY 张数 DESC;
GO
SELECT TOP 5 单据编号, 备注 FROM bd_finish_in WHERE 单据编号 LIKE 'FI-%' AND 备注 LIKE '%ZJ-%';
GO
-- 备注里引用的检验单号在不在
SELECT COUNT(*) AS 备注引用检验单的FI张数 FROM bd_finish_in WHERE 备注 LIKE '%ZJ-2026-09-0001%';
GO
-- 这些 FI 单是否在库存流水 inh 里有对应
SELECT TOP 10 h.单据编号, COUNT(i.id) AS 流水行数, SUM(i.sl) AS 流水数量
FROM bd_finish_in h LEFT JOIN inh i ON i.djbh = h.单据编号
WHERE h.单据编号 LIKE 'FI-%' GROUP BY h.单据编号 ORDER BY h.单据编号 DESC;
GO
SELECT COUNT(DISTINCT h.单据编号) AS FI单有流水的张数, COUNT(i.id) AS 流水行数
FROM bd_finish_in h JOIN inh i ON i.djbh = h.单据编号 WHERE h.单据编号 LIKE 'FI-%';
GO
SELECT TOP 10 单据编号, 单据状态, CONVERT(varchar(19),创建时间,120) AS 创建时间, 备注
FROM bd_finish_in WHERE 单据编号 LIKE 'FI-%' ORDER BY 单据日期 DESC;
