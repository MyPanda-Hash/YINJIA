SET NOCOUNT ON;
DECLARE @no nvarchar(60) = N'IJ-2026-99-0001';
IF EXISTS (SELECT 1 FROM dbo.qc_insp WHERE 单据编号 = @no) BEGIN PRINT N'[SKIP] fixture 已存在'; RETURN; END
INSERT INTO dbo.qc_insp (单据编号, 单据日期, 单据状态, 供应商, 供应商代码, 采购订单号, 批次号, 检验类型,
                         asp_user1, asp_time1)
VALUES (@no, CAST(GETDATE() AS date), N'草稿', N'复现用测试供应商', N'TEST', N'YJ-TEST-0001', N'20261205', N'抽检',
        N'admin', SYSDATETIME());
INSERT INTO dbo.qc_insp_detail (单据编号, 物料编码, 物料名称, 规格型号, 送检数量, 合格数量, 不合格数量, 批次号, 特采, asp_user1, asp_time1)
VALUES (@no, N'YJ-YCYX-056', N'折叠棉', N'68*48.5*319.5-1mm', 10, 10, 0, N'20261205', 0, N'admin', SYSDATETIME());
SELECT h.单据编号, h.单据日期, h.单据状态,
       (SELECT COUNT(*) FROM dbo.qc_insp_detail d WHERE d.单据编号=h.单据编号) AS 明细行
FROM dbo.qc_insp h WHERE h.单据编号 = @no;
