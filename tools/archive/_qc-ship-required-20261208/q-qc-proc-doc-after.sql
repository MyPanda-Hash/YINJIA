SET NOCOUNT ON;
SELECT 单据编号, 总结论, 处理方式, ISNULL(内部批次清单,N'') AS 批次清单 FROM qc_proc_insp_head WHERE 单据编号 = N'ZC-2026-12-0009';
SELECT 行号, 检验项目, 结果判断 FROM qc_proc_insp_detail WHERE 单据编号 = N'ZC-2026-12-0009' AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY id;
