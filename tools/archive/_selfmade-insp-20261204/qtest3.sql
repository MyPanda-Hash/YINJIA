SET NOCOUNT ON;
SELECT panel_code, label, col_name, tab_key, col_group FROM yj_field WHERE panel_code IN (N'QC_INSP_REQ',N'QC_INSP_REQ_SERIES') AND place=N'detail' ORDER BY panel_code, seq;
SELECT * FROM qc_insp_req WHERE 物料编号=N'YJ-XH-001';
SELECT * FROM qc_insp_req_series WHERE 物料编号 IN (N'Y-S-Z',N'YJ-SX-061-3');
