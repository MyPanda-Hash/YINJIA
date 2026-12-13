SET NOCOUNT ON;
SELECT 'LOGTABLES' AS 段, name FROM sys.tables WHERE name LIKE '%trail%' OR name LIKE '%audit%' OR name LIKE '%doc_log%';
SELECT 'REC_DETAIL_COLS' AS 段, c.name AS 列 FROM sys.columns c WHERE c.object_id=OBJECT_ID('qc_insp_rec_detail') ORDER BY c.column_id;
SELECT 'CAT_ROWS' AS 段, COUNT(*) AS n FROM qc_catalog_detail WHERE 检验单号='IJ-2026-12-0003';
SELECT 'LINK_ROWS' AS 段, COUNT(*) AS n FROM form_flow_link WHERE target_form_no='IJ-2026-12-0003' OR source_form_no='IJ-2026-12-0003';
SELECT 'PI' AS 段, id, 单据编号, 单据状态, asp_cancel, 采购订单号, 批次号, 批次键 FROM bd_purchase_in WHERE 单据编号='PI-2026-12-0139';
