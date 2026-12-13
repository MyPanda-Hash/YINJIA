/* 测试库:造两张验证单,验证 2026-12-16 最终口径 ——
     A) TEST-BATCH-20261213-03:数量 1000,三个已打印号(-01 500 / -02 200 / -03 100),原行 200 未打印。
        · 只勾三个已打印 ⇒ 允许(分 3 个明细);再加未打印 200 ⇒ 拒绝。
     B) TEST-BATCH-20261213-04:数量 600,一个已打印号(-04 300),原行 300 未打印。
        · 未打印 300 并入该批(号取 -04)⇒ 一行 600。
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
DECLARE @o3 NVARCHAR(40) = N'TEST-BATCH-20261213-03';
DECLARE @o4 NVARCHAR(40) = N'TEST-BATCH-20261213-04';
DECLARE @tplHead NVARCHAR(40) = (SELECT TOP 1 单据编号 FROM dbo.bd_pu_label ORDER BY id DESC);
DECLARE @no NVARCHAR(40), @qty DECIMAL(18,4), @lineId INT, @lbl NVARCHAR(40), @batch NVARCHAR(40);

-- 幂等清理
DELETE FROM dbo.bl_pu_label WHERE 单据编号 IN (SELECT 单据编号 FROM dbo.bd_pu_label WHERE 采购订单号 IN (@o3, @o4));
DELETE FROM dbo.bd_pu_label WHERE 采购订单号 IN (@o3, @o4);
DELETE FROM dbo.bl_pu_order WHERE 单据编号 IN (@o3, @o4);
DELETE FROM dbo.bd_pu_order WHERE 单据编号 IN (@o3, @o4);
DELETE FROM dbo.yj_doc_status WHERE panel_code = 'PU_ORDER' AND doc_no IN (@o3, @o4);

DECLARE @hc NVARCHAR(MAX) = STUFF((SELECT ',' + QUOTENAME(COLUMN_NAME) FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_NAME = 'bd_pu_order' AND COLUMN_NAME <> 'id' ORDER BY ORDINAL_POSITION FOR XML PATH('')), 1, 1, '');
DECLARE @lc NVARCHAR(MAX) = STUFF((SELECT ',' + QUOTENAME(COLUMN_NAME) FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_NAME = 'bl_pu_order' AND COLUMN_NAME <> 'id' ORDER BY ORDINAL_POSITION FOR XML PATH('')), 1, 1, '');
DECLARE @lhc NVARCHAR(MAX) = STUFF((SELECT ',' + QUOTENAME(COLUMN_NAME) FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_NAME = 'bd_pu_label' AND COLUMN_NAME <> 'id' ORDER BY ORDINAL_POSITION FOR XML PATH('')), 1, 1, '');
DECLARE @llc NVARCHAR(MAX) = STUFF((SELECT ',' + QUOTENAME(COLUMN_NAME) FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_NAME = 'bl_pu_label' AND COLUMN_NAME <> 'id' ORDER BY ORDINAL_POSITION FOR XML PATH('')), 1, 1, '');

/* ── 订单 A:三批已打印 ── */
SET @no = @o3; SET @qty = 1000;
SELECT * INTO #h1 FROM dbo.bd_pu_order WHERE 单据编号 = @src;
UPDATE #h1 SET 单据编号 = @no, 单据日期 = CAST(GETDATE() AS DATE), 单据状态 = N'已审核',
              审核人 = N'admin', 审核时间 = GETDATE(), asp_user1 = N'admin', asp_time1 = GETDATE(),
              外部数据ID = NULL, 外部单据号 = NULL, 外部指纹 = NULL;
EXEC('INSERT INTO dbo.bd_pu_order (' + @hc + ') SELECT ' + @hc + ' FROM #h1');
DROP TABLE #h1;
SELECT * INTO #l1 FROM dbo.bl_pu_order WHERE 单据编号 = @src;
UPDATE #l1 SET 单据编号 = @no, 数量 = @qty, 数量2 = @qty, 金额 = @qty * 0.5, 含税金额 = @qty * 0.5,
              现存量 = NULL, 备注 = N'批号分账-三批已打印';
EXEC('INSERT INTO dbo.bl_pu_order (' + @lc + ') SELECT ' + @lc + ' FROM #l1');
DROP TABLE #l1;
INSERT INTO dbo.yj_doc_status (panel_code, doc_no, shr, shsj, canceled, saved)
VALUES ('PU_ORDER', @no, N'admin', GETDATE(), 'N', 'Y');

/* ── 订单 B:单批号 + 未打印 ── */
SET @no = @o4; SET @qty = 600;
SELECT * INTO #h2 FROM dbo.bd_pu_order WHERE 单据编号 = @src;
UPDATE #h2 SET 单据编号 = @no, 单据日期 = CAST(GETDATE() AS DATE), 单据状态 = N'已审核',
              审核人 = N'admin', 审核时间 = GETDATE(), asp_user1 = N'admin', asp_time1 = GETDATE(),
              外部数据ID = NULL, 外部单据号 = NULL, 外部指纹 = NULL;
EXEC('INSERT INTO dbo.bd_pu_order (' + @hc + ') SELECT ' + @hc + ' FROM #h2');
DROP TABLE #h2;
SELECT * INTO #l2 FROM dbo.bl_pu_order WHERE 单据编号 = @src;
UPDATE #l2 SET 单据编号 = @no, 数量 = @qty, 数量2 = @qty, 金额 = @qty * 0.5, 含税金额 = @qty * 0.5,
              现存量 = NULL, 备注 = N'批号分账-单批号+未打印';
EXEC('INSERT INTO dbo.bl_pu_order (' + @lc + ') SELECT ' + @lc + ' FROM #l2');
DROP TABLE #l2;
INSERT INTO dbo.yj_doc_status (panel_code, doc_no, shr, shsj, canceled, saved)
VALUES ('PU_ORDER', @no, N'admin', GETDATE(), 'N', 'Y');

/* ── 材料码打印单 ── */
DECLARE @t TABLE (rn INT, ord NVARCHAR(40), lbl NVARCHAR(40), batch NVARCHAR(40), qty DECIMAL(18,4));
INSERT INTO @t VALUES
  (1, @o3, N'MQ-2026-12-0031', N'20261213-01', 500),
  (2, @o3, N'MQ-2026-12-0032', N'20261213-02', 200),
  (3, @o3, N'MQ-2026-12-0033', N'20261213-03', 100),
  (4, @o4, N'MQ-2026-12-0034', N'20261213-04', 300);

DECLARE @rn INT;
SET @rn = 1;
WHILE @rn <= 4
BEGIN
  SELECT @no = ord, @lbl = lbl, @batch = batch, @qty = qty FROM @t WHERE rn = @rn;
  SET @lineId = (SELECT TOP 1 id FROM dbo.bl_pu_order WHERE 单据编号 = @no ORDER BY 行号);

  SELECT * INTO #lh FROM dbo.bd_pu_label WHERE 单据编号 = @tplHead;
  UPDATE #lh SET 单据编号 = @lbl, 采购订单号 = @no, 批次号 = @batch, 打印时间 = GETDATE(),
                 asp_cancel = 'N';
  EXEC('INSERT INTO dbo.bd_pu_label (' + @lhc + ') SELECT ' + @lhc + ' FROM #lh');
  DROP TABLE #lh;

  SELECT TOP 1 * INTO #ll FROM dbo.bl_pu_label WHERE 单据编号 = @tplHead;
  UPDATE #ll SET 单据编号 = @lbl, 采购订单行id = @lineId, 采购订单行号 = N'1', 打印数量 = @qty,
                 asp_cancel = 'N', 补登 = 'N', 去向单据 = NULL;
  EXEC('INSERT INTO dbo.bl_pu_label (' + @llc + ') SELECT ' + @llc + ' FROM #ll');
  DROP TABLE #ll;

  SET @rn = @rn + 1;
END

-- 号池推到 10,避免生单预告号与上面造出来的号撞号
IF NOT EXISTS (SELECT 1 FROM dbo.yj_batch_no_seq WHERE 物料编码 = N'YJ-AJ-009' AND 日期 = CAST(GETDATE() AS DATE))
  INSERT INTO dbo.yj_batch_no_seq (物料编码, 日期, 当前流水) VALUES (N'YJ-AJ-009', CAST(GETDATE() AS DATE), 10);
ELSE
  UPDATE dbo.yj_batch_no_seq SET 当前流水 = 10 WHERE 物料编码 = N'YJ-AJ-009' AND 日期 = CAST(GETDATE() AS DATE);

SELECT 'order' AS t, o.单据编号, l.数量
FROM dbo.bd_pu_order o JOIN dbo.bl_pu_order l ON l.单据编号 = o.单据编号
WHERE o.单据编号 IN (@o3, @o4);
SELECT 'labels' AS t, h.采购订单号, h.批次号, l.打印数量
FROM dbo.bd_pu_label h JOIN dbo.bl_pu_label l ON l.单据编号 = h.单据编号
WHERE h.采购订单号 IN (@o3, @o4) ORDER BY h.采购订单号, h.批次号;
