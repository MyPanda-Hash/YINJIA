-- 只读对照两个账套的入口、面板、共享分类和业务数据总数。
SELECT DB_NAME(),menu_code,parent_code,title,seq,hidden,is_new FROM dbo.yj_menu_node
WHERE parent_code IN ('qcStandards','qcMonitoring') OR menu_code IN
  ('qcInspReq','qcInspReqSeries','qcAssemblySpec','qcMaterialSpec','qcInspRecDetail','qcSelfInspRecDetail','qcIncomingSummary','qcSelfSummary')
ORDER BY parent_code,seq;
SELECT panel_code,panel_name FROM dbo.yj_panel WHERE panel_code IN
  ('QC_INSP_REQ','QC_INSP_REQ_SERIES','QC_INSP_REC_DETAIL','QC_SELF_INSP_REC_DETAIL');
SELECT ref_key,locale,text FROM dbo.yj_translation
WHERE scope='panel' AND locale IN ('en','ja') AND (ref_key LIKE N'来料检验规范%' OR ref_key LIKE N'检验数据汇总表%');
SELECT cat_name,asp_user1,seq,(SELECT COUNT(*) FROM dbo.yj_share_file f WHERE f.[分类]=c.id) files,
  (SELECT COUNT(*) FROM dbo.yj_share_file_cat ch WHERE ch.parent_id=c.id) children
FROM dbo.yj_share_file_cat c WHERE c.parent_id IS NULL AND cat_name IN (N'来料检验规范（组装）',N'来料检验规范（材料）');
SELECT DB_NAME(),(SELECT COUNT(*) FROM dbo.qc_insp_req) assembly_rows,(SELECT COUNT(*) FROM dbo.qc_insp_req_series) material_rows;
