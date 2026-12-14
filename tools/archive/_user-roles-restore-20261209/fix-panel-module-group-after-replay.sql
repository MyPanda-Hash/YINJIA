/* ============================================================================
 * fix-panel-module-group-after-replay.sql —— 把被 2026-12-09 13:32 重放打回旧值的 module_group 改回来
 * ----------------------------------------------------------------------------
 * 事故：migrate-panel-modules.sql 有 5 条硬编码 UPDATE，重放后把这些面板的分组盖回"第二代"取值：
 *   KHDA/GFDA/ZDGL → 基础资料 、KHDD/CGD → 订单管理 、STOCK_STATUS → 仓库管理 、WLBOM → 生产管理
 * 应有的取值（代码基线 / 本机两账套一致）：客户/供应商/数据字典/物料清单 = 数据建模，
 *   客户订单/采购单 = 智能供应链，库存状况 = WMS管理。
 * 幂等：只在"当前值仍是重放写进去的旧值"时才改，已经是对的就不动（重复执行 0 行）。
 * ⚠ 真实基线以 2026-12-09 00:21 备份为准；本脚本给出的是代码基线口径，如现场另有安排请改这张表再跑。
 * ========================================================================== */
SET NOCOUNT ON;
DECLARE @n int = 0;

UPDATE yj_panel SET module_group = N'数据建模'   WHERE panel_code IN (N'KHDA', N'GFDA', N'ZDGL')                     AND ISNULL(module_group, N'') = N'基础资料';
SET @n += @@ROWCOUNT;
UPDATE yj_panel SET module_group = N'数据建模'   WHERE panel_code = N'WLBOM'                                        AND ISNULL(module_group, N'') = N'生产管理';
SET @n += @@ROWCOUNT;
UPDATE yj_panel SET module_group = N'智能供应链' WHERE panel_code IN (N'KHDD', N'CGD')                              AND ISNULL(module_group, N'') = N'订单管理';
SET @n += @@ROWCOUNT;
UPDATE yj_panel SET module_group = N'WMS管理'    WHERE panel_code = N'STOCK_STATUS'                                AND ISNULL(module_group, N'') = N'仓库管理';
SET @n += @@ROWCOUNT;

PRINT N'[module_group] 修正行数 = ' + CAST(@n AS nvarchar(10));

SELECT ISNULL(module_group, N'(空)') AS 分组, COUNT(*) AS 面板数
  FROM yj_panel
 WHERE panel_code IN (N'KHDA', N'GFDA', N'ZDGL', N'WLBOM', N'KHDD', N'CGD', N'STOCK_STATUS')
 GROUP BY module_group ORDER BY 面板数 DESC;
