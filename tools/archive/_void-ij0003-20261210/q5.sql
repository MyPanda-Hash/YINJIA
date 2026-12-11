SET NOCOUNT ON;
SELECT TOP 15 'TOP_IJ' AS 段, id, 单据编号, 单据日期, 单据状态, asp_cancel, 批次键, 暂收单号, 审核人 FROM qc_insp ORDER BY id DESC;
SELECT 'LIKE0003' AS 段, id, 单据编号, 单据日期, 单据状态, asp_cancel FROM qc_insp WHERE 单据编号 LIKE '%0003%';
SELECT 'CAT' AS 段, name FROM sys.tables WHERE name LIKE '%catalog%' OR name LIKE '%qc_recv%';
