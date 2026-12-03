SET NOCOUNT ON;
SELECT N'【前端护栏验证后 TEST 库状态】' AS k, d.单据编号, d.物料编码, d.asp_cancel, d.asp_user2, d.asp_time2
FROM dbo.qc_insp_detail d WHERE d.单据编号 IN (N'IJ-2026-99-0012', N'IJ-2026-99-0002') ORDER BY d.单据编号;
