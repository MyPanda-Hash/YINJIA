SET NOCOUNT ON;
SELECT TOP 5 单据编号, ISNULL(问题描述责任人,'') a, ISNULL(原因分析责任人,'') b, ISNULL(性能验证责任人,'') c, ISNULL(处理意见责任人,'') d, ISNULL(改善效果验证责任人,'') e, ISNULL(责任人,'') r FROM qc_bhz ORDER BY id DESC;
