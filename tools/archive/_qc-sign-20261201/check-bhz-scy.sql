SET NOCOUNT ON;
SELECT 单据编号, ISNULL(责任人,'') 责任人, ISNULL(问题描述责任人,'') r1, ISNULL(原因分析责任人,'') r2, ISNULL(性能验证责任人,'') r3, ISNULL(处理意见责任人,'') r4, ISNULL(改善效果验证责任人,'') r5, 单据状态 FROM qc_bhz WHERE 单据编号='BHZ-2026-12-0001';
SELECT 单据编号, ISNULL(编制人,'') 编制人, ISNULL(异常描述签名,'') s1, ISNULL(原因分析签名,'') s2, ISNULL(改善对策签名,'') s3, ISNULL(效果跟踪签名,'') s4, ISNULL(品质部意见签名,'') s5, 单据状态 FROM qc_scy WHERE 单据编号='SCY-2026-12-0001';
