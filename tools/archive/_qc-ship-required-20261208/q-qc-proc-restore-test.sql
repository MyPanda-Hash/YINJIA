SET NOCOUNT ON;
BEGIN TRAN;
UPDATE qc_proc_insp_head
   SET 总结论 = NULL, 处理方式 = NULL, 内部批次清单 = NULL
 WHERE 单据编号 = N'ZC-2026-12-0009';
UPDATE qc_proc_insp_detail
   SET 结果判断 = NULL
 WHERE 单据编号 = N'ZC-2026-12-0009' AND ISNULL(asp_cancel,'N') <> 'Y';
UPDATE yj_doc_status
   SET saved = N'N'
 WHERE panel_code = N'QC_PROC_INSP' AND doc_no = N'ZC-2026-12-0009';
COMMIT;
SELECT 单据编号, ISNULL(总结论,N'') AS 总结论, ISNULL(处理方式,N'') AS 处理方式, ISNULL(内部批次清单,N'') AS 批次清单
  FROM qc_proc_insp_head WHERE 单据编号 = N'ZC-2026-12-0009';
SELECT 检验项目, ISNULL(结果判断,N'') AS 结果判断
  FROM qc_proc_insp_detail WHERE 单据编号 = N'ZC-2026-12-0009' AND ISNULL(asp_cancel,'N') <> 'Y';
SELECT doc_no, saved FROM yj_doc_status WHERE panel_code = N'QC_PROC_INSP' AND doc_no = N'ZC-2026-12-0009';
