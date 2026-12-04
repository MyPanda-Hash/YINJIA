SET NOCOUNT ON;
SELECT 单据编号, 送检数量, 合格数量, 不合格数量, 检验结论, 处理意见, 检验人 FROM qc_self_insp_rec WHERE 单据编号=N'ZZJY-2026-12-0001';
SELECT 单据编号, 检验项, 检测标准, 检验方法, 单项判定, 结果1 FROM qc_self_insp_rec_detail WHERE 单据编号=N'ZZJY-2026-12-0001';
