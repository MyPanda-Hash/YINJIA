SET NOCOUNT ON;
SELECT id, 物料编码, 检验状态, ISNULL(asp_cancel,'N') AS cancel, asp_user2
  FROM qc_catalog_detail WHERE 物料编码 LIKE 'TEST-CATDEL-%' ORDER BY id;
GO
SELECT panel_code, doc_no, ISNULL(canceled,'N') AS canceled
  FROM yj_doc_status WHERE doc_no LIKE 'TEST-IJ-CATDEL-%' OR doc_no LIKE 'TEST-JYSJ-CATDEL-%'
 ORDER BY doc_no;
GO
-- 修复后期望:两条目录行 asp_cancel='Y';TEST-IJ-CATDEL-02 的目录行由「删除检验单」自动清理
