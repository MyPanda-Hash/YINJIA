SET NOCOUNT ON;
SELECT COLUMN_NAME, DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME='yj_doc_status' ORDER BY ORDINAL_POSITION;
GO
SELECT 单据编号, 物料名称, 物料编码, 主批次, 物料批次, 检验日期, 送检数量, 合格数量, 不合格数量, 检验人, 来源单号, 检验结论, 处理意见 FROM qc_self_insp_rec ORDER BY id DESC;
GO
