SET NOCOUNT ON;
SELECT h.单据编号, h.产品编码, h.总结论, h.处理方式, h.内部批次清单,
       (SELECT COUNT(*) FROM qc_proc_insp_detail d WHERE d.单据编号 = h.单据编号 AND ISNULL(d.asp_cancel,'N') <> 'Y') AS 明细行数
FROM qc_proc_insp_head h WHERE h.单据编号 = N'ZC-2026-12-0009';
SELECT 单据编号, 行号, 检验项目, 检验方法, 检验要求, 结果判断, 内部批次, ISNULL(asp_cancel,'N') AS 作废
FROM qc_proc_insp_detail WHERE 单据编号 = N'ZC-2026-12-0009' ORDER BY id;
