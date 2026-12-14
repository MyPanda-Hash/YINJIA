-- QC_TC_IN 一物料一单，编码长度与 QC_INSP_REC.物料编码一致。
SET XACT_ABORT ON;
IF OBJECT_ID(N'dbo.qc_tc_in', N'U') IS NULL
   OR NOT EXISTS (SELECT 1 FROM dbo.yj_panel WHERE panel_code = N'QC_TC_IN')
BEGIN
    PRINT N'[SKIP] 当前账套没有来料不合格品处理单';
    RETURN;
END;

BEGIN TRANSACTION;
IF COL_LENGTH(N'dbo.qc_tc_in', N'物料编码') IS NULL
    ALTER TABLE dbo.qc_tc_in ADD [物料编码] nvarchar(100) NULL;

IF NOT EXISTS (SELECT 1 FROM sys.extended_properties
               WHERE class = 1 AND major_id = OBJECT_ID(N'dbo.qc_tc_in')
                 AND minor_id = COLUMNPROPERTY(major_id, N'物料编码', 'ColumnId')
                 AND name = N'MS_Description')
    EXEC sys.sp_addextendedproperty N'MS_Description', N'来料物料编码，生单时取自检验数据记录',
         N'SCHEMA', N'dbo', N'TABLE', N'qc_tc_in', N'COLUMN', N'物料编码';

IF NOT EXISTS (SELECT 1 FROM dbo.yj_field WHERE panel_code = N'QC_TC_IN'
               AND (label = N'物料编码' OR col_name = N'物料编码'))
    INSERT dbo.yj_field (panel_code, col_name, label, label_en, data_type, place, seq, width,
                         editable, required, hidden, visible)
    VALUES (N'QC_TC_IN', N'物料编码', N'物料编码', N'Material Code', N'文本', N'header', 56, 150,
            1, 0, 0, 1);

IF (SELECT COUNT(*) FROM dbo.yj_field WHERE panel_code = N'QC_TC_IN' AND label = N'物料编码'
    AND col_name = N'物料编码' AND place = N'header' AND visible = 1 AND hidden = 0 AND editable = 1) <> 1
    THROW 51000, N'QC_TC_IN 物料编码字段配置不符', 1;

INSERT dbo.yj_translation (scope, ref_key, locale, text, source)
SELECT 'field', N'物料编码', v.locale, v.txt, 'manual'
FROM (VALUES ('en', N'Material Code'), ('ja', N'資材コード')) v(locale, txt)
WHERE NOT EXISTS (SELECT 1 FROM dbo.yj_translation
                  WHERE scope = 'field' AND ref_key = N'物料编码' AND locale = v.locale);

-- 仅补空值。老单缺报告时只认有效来源链上唯一的编码，不按名称推测。
EXEC sys.sp_executesql N'
UPDATE t SET [物料编码] = COALESCE(NULLIF(r.物料编码, N''''), l.code)
FROM dbo.qc_tc_in t
LEFT JOIN dbo.qc_insp_rec r ON r.单据编号 = t.检验数据记录单号
OUTER APPLY (
    SELECT MIN(f.inventory_code) AS code FROM dbo.form_flow_link f
    WHERE f.target_panel_code = N''QC_TC_IN'' AND f.target_form_no = t.单据编号
      AND f.source_panel_code IN (N''QC_INSP_REC'', N''QC_INSP'', N''QC_RETURN'')
      AND f.link_status = N''ACTIVE'' AND f.inventory_code <> N''''
    HAVING COUNT(DISTINCT f.inventory_code) = 1
) l
WHERE ISNULL(t.asp_cancel, N''N'') <> N''Y'' AND ISNULL(t.物料编码, N'''') = N''''
  AND COALESCE(NULLIF(r.物料编码, N''''), l.code) IS NOT NULL;
PRINT CONCAT(N''[QC_TC_IN] 补齐物料编码 '', @@ROWCOUNT, N'' 行'');';
COMMIT;
