-- 只读核对菜单、面板、英日译名及两张原查询视图行数。
SELECT DB_NAME(),m.menu_code,m.parent_code,m.title,m.seq,m.hidden,m.is_new
FROM dbo.yj_menu_node m WHERE m.parent_code='qcMonitoring'
   OR m.menu_code IN ('qcInspRecDetail','qcSelfInspRecDetail','qcIncomingSummary','qcSelfSummary')
ORDER BY m.seq;

SELECT DB_NAME(),p.panel_code,p.panel_name,p.panel_name_en,p.line_table,p.head_table,
       (SELECT COUNT(*) FROM dbo.yj_role_panel r WHERE r.panel_code=p.panel_code) AS roles,
       (SELECT COUNT(*) FROM dbo.yj_field f WHERE f.panel_code=p.panel_code) AS fields
FROM dbo.yj_panel p WHERE p.panel_code IN ('QC_INSP_REC_DETAIL','QC_SELF_INSP_REC_DETAIL');

SELECT ref_key,locale,text,source FROM dbo.yj_translation
WHERE scope='panel' AND locale IN ('en','ja') AND ref_key LIKE N'检验数据汇总表%';

SELECT DB_NAME(),(SELECT COUNT_BIG(*) FROM dbo.v_qc_insp_rec_detail) AS incoming_rows,
                 (SELECT COUNT_BIG(*) FROM dbo.v_qc_self_insp_rec_detail) AS self_rows;
