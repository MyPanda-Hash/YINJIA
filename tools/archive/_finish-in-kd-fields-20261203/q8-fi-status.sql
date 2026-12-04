SELECT 单据状态, asp_cancel, COUNT(*) AS 张数 FROM bd_finish_in WHERE 单据编号 LIKE 'FI-%'
GROUP BY 单据状态, asp_cancel ORDER BY 单据状态, asp_cancel;
-- 作废的 FI 单里 备注 是哪一类
SELECT TOP 5 单据编号, 单据状态, 备注 FROM bd_finish_in WHERE 单据编号 LIKE 'FI-%' AND asp_cancel='Y';
