SET NOCOUNT ON;
SELECT N'DOC_STATUS' AS k, panel_code, doc_no, canceled, saved, update_at FROM yj_doc_status WHERE panel_code=N'QC_CATALOG';
SELECT N'HEAD' AS k, 单据编号, 单据日期, asp_cancel FROM qc_catalog;
