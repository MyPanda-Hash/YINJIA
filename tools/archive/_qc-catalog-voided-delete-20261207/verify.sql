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
--   ③ C 行(TEST-CATDEL-03):检验单活着时先删报告 → 成功(两单可分别删);目录行保留,
--      点删除记录 → 409(检验单还活着);再删检验单 → 自动 asp_cancel='Y';
--   ④ C2 行(TEST-CATDEL-04):先删检验单 → 成功;目录行保留(报告还活着);
--      再删报告 → 自动 asp_cancel='Y';
--   ⑤ D 行(TEST-CATDEL-05,报告已作废/检验单活着):点「删除记录」被 409 拦;
--      删检验单 TEST-IJ-CATDEL-05 → 自动 asp_cancel='Y'。
