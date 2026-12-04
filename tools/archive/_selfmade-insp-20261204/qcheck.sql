SET NOCOUNT ON;
SELECT place, seq, label, col_name, data_type, ref_panel, ref_field, display_field, editable, required, hidden, visible
FROM yj_field WHERE panel_code=N'QC_SELF_INSP_REC' AND place<>N'detail' ORDER BY place, seq;
SELECT COUNT(*) AS detail_fields FROM yj_field WHERE panel_code=N'QC_SELF_INSP_REC' AND place=N'detail';
