SET NOCOUNT ON;
SET XACT_ABORT ON;
BEGIN TRAN;
UPDATE dbo.bl_purchase_in
SET 仓库 = N'恒亿仓'
WHERE id = 2205 AND 单据编号 = N'PI-2026-12-0488' AND 存货编码 = N'YJ-SX-034'
  AND 实收数量 = 4753 AND 仓库 = N'华北工控仓';
IF @@ROWCOUNT <> 1 THROW 51010, N'回滚 bl_purchase_in 行数不为 1', 1;
UPDATE dbo.inh
SET 仓库编码 = N'YCL-01', 仓库名称 = N'恒亿仓'
WHERE id = 10538 AND rid = 2205 AND 单据编号 = N'PI-2026-12-0488'
  AND 仓库编码 = N'CK00006' AND 仓库名称 = N'华北工控仓';
IF @@ROWCOUNT <> 1 THROW 51011, N'回滚 inh 行数不为 1', 1;
COMMIT;
SELECT 'bl' AS 对象, id, 单据编号, 存货编码, 实收数量, 仓库 FROM dbo.bl_purchase_in WHERE id = 2205;
SELECT 'inh' AS 对象, id, 仓库编码, 仓库名称 FROM dbo.inh WHERE id = 10538;
