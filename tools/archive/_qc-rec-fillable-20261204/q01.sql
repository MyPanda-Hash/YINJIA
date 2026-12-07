SET NOCOUNT ON;
SELECT panel_code, doc_no, status FROM yj_doc_status WHERE panel_code = N'QC_SELF_INSP_REC';
GO
SELECT 单据编号, 物料名称, 物料编码, 主批次, 物料批次, 检验日期, 送检数量, 合格数量, 不合格数量, 检验人, 来源单号, 检验结论, 处理意见
FROM qc_self_insp_rec ORDER BY id DESC;
GO
SELECT place, seq, col_name, label, data_type, editable, required, hidden, visible
FROM yj_field WHERE panel_code = N'QC_SELF_INSP_REC' AND place <> N'detail' ORDER BY place, seq;
