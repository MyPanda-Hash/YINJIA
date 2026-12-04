SET NOCOUNT ON;
SELECT panel_code, col_name, seq, editable FROM yj_field
 WHERE (panel_code='QC_BHZ' AND col_name IN ('问题描述责任人','原因分析责任人','性能验证责任人','处理意见责任人','改善效果验证责任人','研发部意见结论','产品开发部意见结论'))
    OR (panel_code='QC_BHC' AND (col_name LIKE '%结论' OR col_name='不合格报告单号'))
    OR (panel_code='QC_JJF' AND (col_name='编制人' OR col_name='责任人' OR col_name LIKE '%结论'))
    OR (panel_code='QC_SCP' AND (col_name IN ('编制人','责任人','材料来源描述责任人','测试结果责任人') OR col_name LIKE '%结论'))
    OR (panel_code='QC_SCY' AND col_name LIKE '%签名')
 ORDER BY panel_code, seq;
