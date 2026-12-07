SELECT panel_code, seq, label, col_name, data_type, editable, visible, hidden FROM yj_field WHERE panel_code IN (N'QC_BHC',N'QC_BHCP') AND label IN (N'生产量',N'不合格品数量',N'不合格品比例') ORDER BY panel_code, seq;
SELECT 'qc_bhc' AS t, COLUMN_NAME, DATA_TYPE, CHARACTER_MAXIMUM_LENGTH, NUMERIC_PRECISION, NUMERIC_SCALE FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME='qc_bhc' AND COLUMN_NAME IN (N'生产量',N'不合格品数量',N'不合格品比例')
UNION ALL SELECT 'qc_bhc_cp', COLUMN_NAME, DATA_TYPE, CHARACTER_MAXIMUM_LENGTH, NUMERIC_PRECISION, NUMERIC_SCALE FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME='qc_bhc_cp' AND COLUMN_NAME IN (N'生产量',N'不合格品数量',N'不合格品比例');
SELECT TOP 20 单据编号, 生产量, 不合格品数量 AS ng, 不合格品比例 AS ratio FROM qc_bhc ORDER BY id DESC;
