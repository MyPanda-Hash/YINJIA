/* 测试库:MARK 订单 TEST-BATCH-20261213-01 再补两张材料码打印单(批次 -02 / -03),
   让同一采购订单行同时拥有 3 个不同批次号的「已打印待生单」,用于验证
   「未打印量:合并 还是 另取新号」。只允许测试库。 */
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
IF DB_NAME() <> N'HSDZ_MES_TEST'
BEGIN
  RAISERROR(N'只允许在测试库 HSDZ_MES_TEST 执行', 16, 1);
  RETURN;
END
SET NOCOUNT ON;

DECLARE @order NVARCHAR(40) = N'TEST-BATCH-20261213-01';
DECLARE @tpl NVARCHAR(40) = N'MQ-2026-12-0015';
DECLARE @no2 NVARCHAR(40) = N'MQ-2026-12-0016';
DECLARE @no3 NVARCHAR(40) = N'MQ-2026-12-0017';

DECLARE @headCols NVARCHAR(MAX) = STUFF((
  SELECT ',' + QUOTENAME(COLUMN_NAME) FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_NAME = 'bd_pu_label' AND COLUMN_NAME <> 'id' ORDER BY ORDINAL_POSITION
  FOR XML PATH('')), 1, 1, '');
DECLARE @lineCols NVARCHAR(MAX) = STUFF((
  SELECT ',' + QUOTENAME(COLUMN_NAME) FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_NAME = 'bl_pu_label' AND COLUMN_NAME <> 'id' ORDER BY ORDINAL_POSITION
  FOR XML PATH('')), 1, 1, '');

-- 清掉重复(幂等)
DELETE FROM dbo.bl_pu_label WHERE 单据编号 IN (@no2, @no3);
DELETE FROM dbo.bd_pu_label WHERE 单据编号 IN (@no2, @no3);

SELECT * INTO #h FROM dbo.bd_pu_label WHERE 单据编号 = @tpl;
UPDATE #h SET 单据编号 = @no2, 批次号 = N'20261213-02', 打印时间 = GETDATE();
EXEC('INSERT INTO dbo.bd_pu_label (' + @headCols + ') SELECT ' + @headCols + ' FROM #h');
DROP TABLE #h;

SELECT * INTO #h2 FROM dbo.bd_pu_label WHERE 单据编号 = @tpl;
UPDATE #h2 SET 单据编号 = @no3, 批次号 = N'20261213-03', 打印时间 = GETDATE();
EXEC('INSERT INTO dbo.bd_pu_label (' + @headCols + ') SELECT ' + @headCols + ' FROM #h2');
DROP TABLE #h2;

SELECT * INTO #l FROM dbo.bl_pu_label WHERE 单据编号 = @tpl;
UPDATE #l SET 单据编号 = @no2, 打印数量 = 300;
EXEC('INSERT INTO dbo.bl_pu_label (' + @lineCols + ') SELECT ' + @lineCols + ' FROM #l');
DROP TABLE #l;

SELECT * INTO #l2 FROM dbo.bl_pu_label WHERE 单据编号 = @tpl;
UPDATE #l2 SET 单据编号 = @no3, 打印数量 = 100;
EXEC('INSERT INTO dbo.bl_pu_label (' + @lineCols + ') SELECT ' + @lineCols + ' FROM #l2');
DROP TABLE #l2;

SELECT h.单据编号, h.批次号, l.打印数量, l.采购订单行id
FROM dbo.bd_pu_label h JOIN dbo.bl_pu_label l ON l.单据编号 = h.单据编号
WHERE h.采购订单号 = @order ORDER BY h.批次号;
