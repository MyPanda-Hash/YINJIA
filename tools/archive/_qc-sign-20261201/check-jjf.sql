SET NOCOUNT ON;
SELECT 单据编号, ISNULL(编制人,'') 编制人, ISNULL(责任人,'') 责任人, ISNULL(产品开发部性能意见结论,'') 性能结论, ISNULL(产品开发部工艺意见结论,'') 工艺结论, ISNULL(品质部意见结论,'') 品质结论, ISNULL(责任部门,'') 责任部门, 单据状态, asp_user1
FROM qc_jjf WHERE 单据编号='JJF-2026-12-0001';
