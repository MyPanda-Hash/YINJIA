SET NOCOUNT ON;
SELECT TOP 5 单据编号, 来源单号, 送检数量, 合格数量, 不合格数量 FROM qc_self_insp_rec ORDER BY id DESC;
GO
