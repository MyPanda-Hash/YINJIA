SET NOCOUNT ON;
SELECT id, 物料编码, 检验状态, ISNULL(asp_cancel,'N') AS cancel, asp_user2
  FROM qc_catalog_detail WHERE 物料编码 LIKE 'TEST-CATDEL-%' ORDER BY id;
GO
SELECT panel_code, doc_no, ISNULL(canceled,'N') AS canceled
  FROM yj_doc_status WHERE doc_no LIKE 'TEST-IJ-CATDEL-%' OR doc_no LIKE 'TEST-JYSJ-CATDEL-%'
 ORDER BY doc_no;
GO
-- 修复后期望:
--   ① A 行(TEST-CATDEL-01,两张单都作废):点「删除记录」成功 → asp_cancel='Y';
--   ② B 行(TEST-CATDEL-02):删检验单 → 自动 asp_cancel='Y';
--   ③ C 行(TEST-CATDEL-03):先删报告被 409 拦;删检验单 → 自动 asp_cancel='Y';
--      再删报告 TEST-JYSJ-CATDEL-03 → 成功(挂靠检验单已作废);
--   ④ D 行(TEST-CATDEL-04,报告已作废/检验单活着):点「删除记录」被 409 拦;
--      删检验单 TEST-IJ-CATDEL-04 → 自动 asp_cancel='Y'。
