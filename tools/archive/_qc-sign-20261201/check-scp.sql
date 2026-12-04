SET NOCOUNT ON;
SELECT 单据编号, ISNULL(编制人,'') 编制人, ISNULL(责任人,'') 责任人, ISNULL(材料来源描述责任人,'') 来源责任人, ISNULL(测试结果责任人,'') 测试责任人, ISNULL(研发部意见结论,'') 研发结论, ISNULL(产品开发部意见结论,'') 开发结论, ISNULL(品质部意见结论,'') 品质结论, 单据状态
FROM qc_scp WHERE 单据编号='SCP-2026-12-0001';
