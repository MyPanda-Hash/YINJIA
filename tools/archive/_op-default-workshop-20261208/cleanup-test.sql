SET NOCOUNT ON;
DELETE FROM dbo.bs_prod_line WHERE 生产线 IN (N'投料1', N'投料2') AND asp_user1 = N'probe-op-shop-20261208';
PRINT N'删除夹具产线 = ' + CAST(@@ROWCOUNT AS NVARCHAR(10));
DELETE FROM dbo.bs_op WHERE 工序编码 = N'OP-TL' AND asp_user1 = N'probe-op-shop-20261208';
PRINT N'删除夹具工序 = ' + CAST(@@ROWCOUNT AS NVARCHAR(10));
SELECT COUNT(*) AS 残留产线 FROM dbo.bs_prod_line WHERE 生产线 IN (N'投料1', N'投料2');
SELECT COUNT(*) AS 残留工序 FROM dbo.bs_op WHERE 工序编码 = N'OP-TL';
