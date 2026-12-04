SELECT panel_code, place, seq, label, col_name, data_type, width, editable, hidden, visible
FROM yj_field WHERE panel_code IN ('RD_ASM_BOM','QC_RETURN') AND label=N'备注' ORDER BY panel_code, place;
