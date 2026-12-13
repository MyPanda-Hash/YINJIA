/* 测试库:给 TEST-BATCH-20261213-02 再加一条**不同物料**的明细(YJ-KBL-002 热缩袋 600),
   并给它挂一张材料码打印单(批次 20261213-06 / 300),用于验证用户口径第 3 条:
   「不同物料不同批次号(没有同一物料多批次号的情况)已打印和未打印可以一起生单
    (相当于未打印取各自对应的物料的批次号)」。只允许测试库。 */
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
IF DB_NAME() <> N'HSDZ_MES_TEST'
BEGIN
  RAISERROR(N'只允许在测试库 HSDZ_MES_TEST 执行', 16, 1);
  RETURN;
END
SET NOCOUNT ON;

DECLARE @order NVARCHAR(40) = N'TEST-BATCH-20261213-02';
DECLARE @no NVARCHAR(40) = N'MQ-2026-12-0024';
DECLARE @tplHead NVARCHAR(40) = N'MQ-2026-12-0015';
DECLARE @tplLine INT = (SELECT TOP 1 id FROM dbo.bl_pu_order WHERE 单据编号 = @order);

DELETE FROM dbo.bl_pu_label WHERE 单据编号 = @no;
DELETE FROM dbo.bd_pu_label WHERE 单据编号 = @no;
DELETE FROM dbo.bl_pu_order WHERE 单据编号 = @order AND 物料编码 = N'YJ-KBL-002';

DECLARE @lineCols NVARCHAR(MAX) = STUFF((
  SELECT ',' + QUOTENAME(COLUMN_NAME) FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_NAME = 'bl_pu_order' AND COLUMN_NAME <> 'id' ORDER BY ORDINAL_POSITION FOR XML PATH('')), 1, 1, '');

SELECT * INTO #l FROM dbo.bl_pu_order WHERE id = @tplLine;
UPDATE #l SET 行号 = N'2', 物料编码 = N'YJ-KBL-002', 物料名称 = N'热缩袋', 规格型号 = N'',
             单位 = N'个', 数量 = 600, 数量2 = 600, 金额 = 300, 含税金额 = 300, 备注 = N'不同物料批号验证';
EXEC('INSERT INTO dbo.bl_pu_order (' + @lineCols + ') SELECT ' + @lineCols + ' FROM #l');
DROP TABLE #l;

DECLARE @lineId INT = (SELECT TOP 1 id FROM dbo.bl_pu_order WHERE 单据编号 = @order AND 物料编码 = N'YJ-KBL-002');

DECLARE @lhCols NVARCHAR(MAX) = STUFF((
  SELECT ',' + QUOTENAME(COLUMN_NAME) FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_NAME = 'bd_pu_label' AND COLUMN_NAME <> 'id' ORDER BY ORDINAL_POSITION FOR XML PATH('')), 1, 1, '');
DECLARE @llCols NVARCHAR(MAX) = STUFF((
  SELECT ',' + QUOTENAME(COLUMN_NAME) FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_NAME = 'bl_pu_label' AND COLUMN_NAME <> 'id' ORDER BY ORDINAL_POSITION FOR XML PATH('')), 1, 1, '');

SELECT * INTO #lh FROM dbo.bd_pu_label WHERE 单据编号 = @tplHead;
UPDATE #lh SET 单据编号 = @no, 采购订单号 = @order, 批次号 = N'20261213-06', 打印时间 = GETDATE();
EXEC('INSERT INTO dbo.bd_pu_label (' + @lhCols + ') SELECT ' + @lhCols + ' FROM #lh');
DROP TABLE #lh;

SELECT * INTO #ll FROM dbo.bl_pu_label WHERE 单据编号 = @tplHead;
UPDATE #ll SET 单据编号 = @no, 采购订单行id = @lineId, 采购订单行号 = N'2', 打印数量 = 300,
             物料编码 = N'YJ-KBL-002', 物料名称 = N'热缩袋', 计量单位 = N'个';
EXEC('INSERT INTO dbo.bl_pu_label (' + @llCols + ') SELECT ' + @llCols + ' FROM #ll');
DROP TABLE #ll;

SELECT 'lines' AS t, id, 行号, 物料编码, 数量 FROM dbo.bl_pu_order WHERE 单据编号 = @order ORDER BY 行号;
SELECT 'labels' AS t, h.批次号, l.物料编码, l.打印数量, l.采购订单行id
FROM dbo.bd_pu_label h JOIN dbo.bl_pu_label l ON l.单据编号 = h.单据编号
WHERE h.采购订单号 = @order ORDER BY h.批次号;
