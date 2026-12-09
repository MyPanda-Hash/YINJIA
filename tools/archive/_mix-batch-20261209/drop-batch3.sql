/* 验证中间态:撤掉第 3 锅,让该工单行回到"还剩 0.6kg"(验证已提交单上的「继续下一锅」)。
   只允许 HSDZ_MES_TEST。 */
SET NOCOUNT ON;
IF DB_NAME() <> N'HSDZ_MES_TEST' THROW 51000, N'只允许 HSDZ_MES_TEST。', 1;
DELETE FROM dbo.wo_mixing_list WHERE 工单号 = N'GD-2026-12-0017' AND 混料批次 = 3;
SELECT 单据编号, 配料批次号, 混料批次, SUM(计划用量) AS 计划合计 FROM dbo.wo_mixing_list
 WHERE 工单号 = N'GD-2026-12-0017' GROUP BY 单据编号, 配料批次号, 混料批次 ORDER BY 混料批次;
