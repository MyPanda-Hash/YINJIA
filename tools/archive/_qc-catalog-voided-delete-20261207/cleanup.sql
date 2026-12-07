SET NOCOUNT ON;
DELETE FROM yj_usage_log WHERE doc_no LIKE 'TEST-IJ-CATDEL-%' OR doc_no LIKE 'TEST-JYSJ-CATDEL-%';
DELETE FROM qc_catalog_detail WHERE 物料编码 LIKE 'TEST-CATDEL-%';
DELETE FROM qc_insp_rec WHERE 单据编号 LIKE 'TEST-JYSJ-CATDEL-%';
DELETE FROM qc_insp WHERE 单据编号 LIKE 'TEST-IJ-CATDEL-%';
DELETE FROM yj_doc_status WHERE doc_no LIKE 'TEST-IJ-CATDEL-%' OR doc_no LIKE 'TEST-JYSJ-CATDEL-%';
GO
SELECT (SELECT COUNT(*) FROM qc_catalog_detail WHERE 物料编码 LIKE 'TEST-CATDEL-%') AS catalog_left,
       (SELECT COUNT(*) FROM qc_insp WHERE 单据编号 LIKE 'TEST-IJ-CATDEL-%') AS insp_left,
       (SELECT COUNT(*) FROM qc_insp_rec WHERE 单据编号 LIKE 'TEST-JYSJ-CATDEL-%') AS rec_left,
       (SELECT COUNT(*) FROM yj_doc_status WHERE doc_no LIKE 'TEST-IJ-CATDEL-%' OR doc_no LIKE 'TEST-JYSJ-CATDEL-%') AS status_left;
GO
