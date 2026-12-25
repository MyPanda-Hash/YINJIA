SET NOCOUNT ON;
SET XACT_ABORT ON;
BEGIN TRAN;

IF NOT EXISTS (SELECT 1 FROM dbo.bs_wh WHERE 仓库编码 = N'CK00006' AND 仓库名称 = N'华北工控仓')
    THROW 51000, N'bs_wh 缺少 CK00006/华北工控仓', 1;

IF NOT EXISTS (
    SELECT 1 FROM dbo.bl_purchase_in
    WHERE id = 2205 AND 单据编号 = N'PI-2026-12-0488' AND 存货编码 = N'YJ-SX-034'
      AND 实收数量 = 4753 AND 仓库 = N'恒亿仓' AND ISNULL(asp_cancel, 'N') <> 'Y'
)
    THROW 51001, N'bl_purchase_in 2205 前置状态不符', 1;

UPDATE dbo.bl_purchase_in
SET 仓库 = N'华北工控仓'
WHERE id = 2205 AND 单据编号 = N'PI-2026-12-0488' AND 存货编码 = N'YJ-SX-034'
  AND 实收数量 = 4753 AND 仓库 = N'恒亿仓' AND ISNULL(asp_cancel, 'N') <> 'Y';
IF @@ROWCOUNT <> 1
    THROW 51002, N'bl_purchase_in 更新行数不为 1', 1;

IF NOT EXISTS (
    SELECT 1 FROM dbo.inh
    WHERE id = 10538 AND src = 1 AND rid = 2205 AND 单据编号 = N'PI-2026-12-0488'
      AND 物料编码 = N'YJ-SX-034' AND 批号 = N'20261222-01'
      AND 仓库编码 = N'YCL-01' AND 仓库名称 = N'恒亿仓' AND ISNULL(asp_cancel, 'N') <> 'Y'
)
    THROW 51003, N'inh 10538 前置状态不符', 1;

UPDATE dbo.inh
SET 仓库编码 = N'CK00006', 仓库名称 = N'华北工控仓'
WHERE id = 10538 AND src = 1 AND rid = 2205 AND 单据编号 = N'PI-2026-12-0488'
  AND 物料编码 = N'YJ-SX-034' AND 批号 = N'20261222-01'
  AND 仓库编码 = N'YCL-01' AND 仓库名称 = N'恒亿仓' AND ISNULL(asp_cancel, 'N') <> 'Y';
IF @@ROWCOUNT <> 1
    THROW 51004, N'inh 更新行数不为 1', 1;

COMMIT;

SELECT 'bl' AS 对象, id, 单据编号, 存货编码, 实收数量, 仓库
FROM dbo.bl_purchase_in WHERE id = 2205;
SELECT 'inh' AS 对象, id, src, rid, 单据编号, 物料编码, 仓库编码, 仓库名称, 数量, 批号
FROM dbo.inh WHERE id = 10538;
