/* 测试库:第二张验证单 TEST-BATCH-20261213-02(数量 1000、今天、已审核)+ 三张材料码打印单
   (批次 -01 500 / -02 200 / -03 100),用于验证 2026-12-16 口径:
     · 同一物料单个批号 ⇒ 未打印 + 已打印 可以一起生单(号取已打印号)
     · 同一物料多个批号 + 未打印量 ⇒ 放行(2026-12-22 起;未打印量按当天批次号另出一行)
   只允许测试库。 */
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
IF DB_NAME() <> N'HSDZ_MES_TEST'
BEGIN
  RAISERROR(N'只允许在测试库 HSDZ_MES_TEST 执行', 16, 1);
  RETURN;
END
SET NOCOUNT ON;

DECLARE @src NVARCHAR(40) = N'YJ-20261012-09';
DECLARE @dst NVARCHAR(40) = N'TEST-BATCH-20261213-02';
DECLARE @l1 NVARCHAR(40) = N'MQ-2026-12-0021';
DECLARE @l2 NVARCHAR(40) = N'MQ-2026-12-0022';
DECLARE @l3 NVARCHAR(40) = N'MQ-2026-12-0023';
DECLARE @tplHead NVARCHAR(40) = N'MQ-2026-12-0015';

-- 幂等清理
DELETE FROM dbo.bl_pu_order WHERE 单据编号 = @dst;
DELETE FROM dbo.bd_pu_order WHERE 单据编号 = @dst;
DELETE FROM dbo.yj_doc_status WHERE panel_code = 'PU_ORDER' AND doc_no = @dst;
DELETE FROM dbo.bl_pu_label WHERE 单据编号 IN (@l1, @l2, @l3);
DELETE FROM dbo.bd_pu_label WHERE 单据编号 IN (@l1, @l2, @l3);

DECLARE @headCols NVARCHAR(MAX) = STUFF((
  SELECT ',' + QUOTENAME(COLUMN_NAME) FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_NAME = 'bd_pu_order' AND COLUMN_NAME <> 'id' ORDER BY ORDINAL_POSITION FOR XML PATH('')), 1, 1, '');
DECLARE @lineCols NVARCHAR(MAX) = STUFF((
  SELECT ',' + QUOTENAME(COLUMN_NAME) FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_NAME = 'bl_pu_order' AND COLUMN_NAME <> 'id' ORDER BY ORDINAL_POSITION FOR XML PATH('')), 1, 1, '');
DECLARE @lhCols NVARCHAR(MAX) = STUFF((
  SELECT ',' + QUOTENAME(COLUMN_NAME) FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_NAME = 'bd_pu_label' AND COLUMN_NAME <> 'id' ORDER BY ORDINAL_POSITION FOR XML PATH('')), 1, 1, '');
DECLARE @llCols NVARCHAR(MAX) = STUFF((
  SELECT ',' + QUOTENAME(COLUMN_NAME) FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_NAME = 'bl_pu_label' AND COLUMN_NAME <> 'id' ORDER BY ORDINAL_POSITION FOR XML PATH('')), 1, 1, '');

-- 采购订单(头 + 行)
SELECT * INTO #h FROM dbo.bd_pu_order WHERE 单据编号 = @src;
UPDATE #h SET 单据编号 = @dst, 单据日期 = CAST(GETDATE() AS DATE), 单据状态 = N'已审核',
             审核人 = N'admin', 审核时间 = GETDATE(), asp_user1 = N'admin', asp_time1 = GETDATE(),
             外部数据ID = NULL, 外部单据号 = NULL, 外部指纹 = NULL;
EXEC('INSERT INTO dbo.bd_pu_order (' + @headCols + ') SELECT ' + @headCols + ' FROM #h');
DROP TABLE #h;

SELECT * INTO #l FROM dbo.bl_pu_order WHERE 单据编号 = @src;
UPDATE #l SET 单据编号 = @dst, 数量 = 1000, 数量2 = 1000, 单价 = 0.5, 金额 = 500,
             含税单价 = 0.5, 含税金额 = 500, 折扣金额 = 0, 现存量 = NULL, 备注 = N'批号分账验证用(测试库)';
EXEC('INSERT INTO dbo.bl_pu_order (' + @lineCols + ') SELECT ' + @lineCols + ' FROM #l');
DROP TABLE #l;

INSERT INTO dbo.yj_doc_status (panel_code, doc_no, shr, shsj, canceled, saved)
VALUES ('PU_ORDER', @dst, N'admin', GETDATE(), 'N', 'Y');

DECLARE @lineId INT = (SELECT TOP 1 id FROM dbo.bl_pu_order WHERE 单据编号 = @dst);

-- 三张材料码打印单(-01 500 / -02 200 / -03 100),都挂在这一行上
DECLARE @i INT = 0, @no NVARCHAR(40), @batch NVARCHAR(40), @qty DECIMAL(18,4);
WHILE @i < 3
BEGIN
  SET @no = CASE @i WHEN 0 THEN @l1 WHEN 1 THEN @l2 ELSE @l3 END;
  SET @batch = CASE @i WHEN 0 THEN N'20261213-01' WHEN 1 THEN N'20261213-02' ELSE N'20261213-03' END;
  SET @qty = CASE @i WHEN 0 THEN 500 WHEN 1 THEN 200 ELSE 100 END;

  SELECT * INTO #lh FROM dbo.bd_pu_label WHERE 单据编号 = @tplHead;
  UPDATE #lh SET 单据编号 = @no, 采购订单号 = @dst, 批次号 = @batch, 打印时间 = GETDATE();
  EXEC('INSERT INTO dbo.bd_pu_label (' + @lhCols + ') SELECT ' + @lhCols + ' FROM #lh');
  DROP TABLE #lh;

  SELECT * INTO #ll FROM dbo.bl_pu_label WHERE 单据编号 = @tplHead;
  UPDATE #ll SET 单据编号 = @no, 采购订单行id = @lineId, 采购订单行号 = N'1', 打印数量 = @qty;
  EXEC('INSERT INTO dbo.bl_pu_label (' + @llCols + ') SELECT ' + @llCols + ' FROM #ll');
  DROP TABLE #ll;

  SET @i = @i + 1;
END

SELECT h.单据编号, h.批次号, l.打印数量, l.采购订单行id
FROM dbo.bd_pu_label h JOIN dbo.bl_pu_label l ON l.单据编号 = h.单据编号
WHERE h.采购订单号 = @dst ORDER BY h.批次号;
SELECT 'order' AS t, 单据编号, 单据日期, 单据状态 FROM dbo.bd_pu_order WHERE 单据编号 = @dst;
SELECT 'line' AS t, id, 物料编码, 数量 FROM dbo.bl_pu_order WHERE 单据编号 = @dst;
