SET NOCOUNT ON;
SELECT id, 单据编号, 送检数量, 合格数量, 不合格数量, 检验结论, 处理意见, 结果列数, asp_user2, asp_time2
FROM qc_self_insp_rec WHERE 单据编号=N'ZZJY-2026-12-0002';
GO
SELECT id, 单据编号, 检验项, 检测标准, 检验方法, 单项判定, asp_user1, asp_time1
FROM qc_self_insp_rec_detail WHERE 单据编号=N'ZZJY-2026-12-0002';
GO
