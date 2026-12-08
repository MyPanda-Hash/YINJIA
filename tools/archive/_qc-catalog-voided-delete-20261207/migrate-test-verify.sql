SET NOCOUNT ON;
SELECT id, 物料编码, ISNULL(asp_cancel, 'N') AS cancel, asp_user2
  FROM qc_catalog_detail WHERE 物料编码 LIKE 'TEST-CATDEL-MIG%' ORDER BY id;
GO
-- 期望:MIG1 cancel=N(报告还活着);MIG2 cancel=Y / asp_user2=migration
DELETE FROM qc_catalog_detail WHERE 物料编码 LIKE 'TEST-CATDEL-MIG%';
DELETE FROM yj_doc_status WHERE doc_no LIKE 'TEST-IJ-MIG%' OR doc_no LIKE 'TEST-JYSJ-MIG%';
DELETE FROM qc_insp_rec WHERE 单据编号 LIKE 'TEST-JYSJ-MIG%';
DELETE FROM qc_insp WHERE 单据编号 LIKE 'TEST-IJ-MIG%';
GO
