/* 验证收尾:清掉本轮在测试账套造的数据(混料单 3 锅 + 混料最大重量 + 验证用 BOM)。
   只允许 HSDZ_MES_TEST;幂等。 */
SET NOCOUNT ON;
IF DB_NAME() <> N'HSDZ_MES_TEST' THROW 51000, N'只允许 HSDZ_MES_TEST。', 1;

DELETE FROM dbo.wo_mixing_list WHERE 工单号 = N'GD-2026-12-0017';
UPDATE dbo.plang SET 混料最大重量 = NULL WHERE pl_no = N'GD-2026-12-0017' AND pl_xc = 1;
DELETE FROM dbo.bs_mix_bom WHERE 单据编号 = N'MB-T2901';

SELECT (SELECT COUNT(*) FROM dbo.wo_mixing_list WHERE 工单号 = N'GD-2026-12-0017') AS 混料残留,
       (SELECT COUNT(*) FROM dbo.bs_mix_bom WHERE 单据编号 = N'MB-T2901') AS BOM残留,
       (SELECT ISNULL(混料最大重量, -1) FROM dbo.plang WHERE pl_no = N'GD-2026-12-0017' AND pl_xc = 1) AS 混料最大重量;
