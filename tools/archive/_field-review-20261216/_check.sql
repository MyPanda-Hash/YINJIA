-- 仅汇总本次改动的登记及业务状态，不输出单据内容。
SET NOCOUNT ON;
SELECT DB_NAME() AS db_name, COUNT(*) AS logged,
       (SELECT COUNT(*) FROM dbo.yj_panel) AS panels,
       (SELECT COUNT(*) FROM dbo.yj_field) AS fields FROM dbo.yj_schema_log;
SELECT script_name, content_hash FROM dbo.yj_schema_log WHERE script_name IN (
    N'migrate-rd-sheet-order-20261216.sql',
    N'migrate-rd-record-basics-20261216.sql',
    N'migrate-qc-field-review-20261216.sql',
    N'migrate-pu-delivery-header-20261216.sql',
    N'migrate-spike-water-group-owner-20261216.sql',
    N'migrate-qc-shared-specs-20261216.sql'
) ORDER BY script_name;
SELECT (SELECT COUNT(*) FROM dbo.yj_share_file_cat WHERE parent_id IS NULL AND cat_name IN
           (N'来料检验规范（组装）',N'来料检验规范（材料）')) AS specFolders,
       (SELECT COUNT(*) FROM dbo.yj_field WHERE panel_code='RD_SPIKE_WATER' AND label=N'项目归属' AND place='detail') AS groups,
       (SELECT COUNT(*) FROM dbo.yj_field WHERE panel_code='RD_PROD_INFO' AND label=N'主要性能描述'
             AND col_name=N'特殊性能描述' AND data_type=N'多行文本') AS perf,
       (SELECT COUNT(*) FROM dbo.yj_field WHERE panel_code='QC_INSP_REQ' AND label=N'物料类别'
             AND dict_sql LIKE N'%T筒%' AND dict_sql LIKE N'%PP管%') AS inspection,
       COL_LENGTH('dbo.rd_spec_doc_detail',N'表区行序') AS pos,
       COL_LENGTH('dbo.bd_pu_print',N'送货地址') AS site,
       COL_LENGTH('dbo.bd_pu_print',N'送货日期') AS day_size;
SELECT (SELECT COUNT(*) FROM dbo.yj_doc_status WHERE doc_no IN ('JYSJ-2026-12-0048','JYSJ-2026-12-0049')) AS status_count,
       (SELECT COUNT(*) FROM dbo.yj_form_approval WHERE form_no IN ('JYSJ-2026-12-0048','JYSJ-2026-12-0049')) AS trail_count;
