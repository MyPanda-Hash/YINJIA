SET NOCOUNT ON;
SELECT id AS 行id FROM dbo.qc_insp_detail WHERE 单据编号 = N'IJ-2026-99-0002' AND ISNULL(asp_cancel,N'N') <> N'Y';
