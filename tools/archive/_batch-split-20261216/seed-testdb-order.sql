/* 只在测试库造一张「今天日期、已审核」的采购订单,用于验证「未打印量:合并 / 另取新号」弹窗。
   做法:从一张已审核的旧单整行复制(保证列齐全),再改单号/日期/审核人。
   注意:库名不是 HSDZ_MES_TEST 直接报错退出。 */
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
IF DB_NAME() <> N'HSDZ_MES_TEST'
BEGIN
  RAISERROR(N'只允许在测试库 HSDZ_MES_TEST 执行', 16, 1);
  RETURN;
END
SET NOCOUNT ON;

DECLARE @src NVARCHAR(40) = N'YJ-20261012-09';
DECLARE @dst NVARCHAR(40) = N'TEST-BATCH-20261213-01';

IF EXISTS (SELECT 1 FROM dbo.bd_pu_order WHERE 单据编号 = @dst)
BEGIN
  DELETE FROM dbo.bl_pu_order WHERE 单据编号 = @dst;
  DELETE FROM dbo.bd_pu_order WHERE 单据编号 = @dst;
  DELETE FROM dbo.yj_doc_status WHERE panel_code = 'PU_ORDER' AND doc_no = @dst;
END

DECLARE @headCols NVARCHAR(MAX) = STUFF((
  SELECT ',' + QUOTENAME(COLUMN_NAME) FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_NAME = 'bd_pu_order' AND COLUMN_NAME <> 'id' ORDER BY ORDINAL_POSITION
  FOR XML PATH('')), 1, 1, '');
DECLARE @lineCols NVARCHAR(MAX) = STUFF((
  SELECT ',' + QUOTENAME(COLUMN_NAME) FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_NAME = 'bl_pu_order' AND COLUMN_NAME <> 'id' ORDER BY ORDINAL_POSITION
  FOR XML PATH('')), 1, 1, '');

SELECT * INTO #h FROM dbo.bd_pu_order WHERE 单据编号 = @src;
UPDATE #h SET 单据编号 = @dst, 单据日期 = CAST(GETDATE() AS DATE), 单据状态 = N'已审核',
             审核人 = N'admin', 审核时间 = GETDATE(),
             asp_user1 = N'admin', asp_time1 = GETDATE(), asp_user2 = NULL, asp_time2 = NULL,
             外部数据ID = NULL, 外部单据号 = NULL, 外部指纹 = NULL;
EXEC('INSERT INTO dbo.bd_pu_order (' + @headCols + ') SELECT ' + @headCols + ' FROM #h');
DROP TABLE #h;

SELECT * INTO #l FROM dbo.bl_pu_order WHERE 单据编号 = @src;
UPDATE #l SET 单据编号 = @dst, 数量 = 1000, 数量2 = 1000, 单价 = 0.5, 金额 = 500,
             含税单价 = 0.5, 含税金额 = 500, 折扣金额 = 0, 现存量 = NULL, 备注 = N'分批生单验证用(测试库)';
EXEC('INSERT INTO dbo.bl_pu_order (' + @lineCols + ') SELECT ' + @lineCols + ' FROM #l');
DROP TABLE #l;

INSERT INTO dbo.yj_doc_status (panel_code, doc_no, shr, shsj, canceled, saved)
VALUES ('PU_ORDER', @dst, N'admin', GETDATE(), 'N', 'Y');

SELECT 'head' AS t, 单据编号, 单据日期, 单据状态, 审核人 FROM dbo.bd_pu_order WHERE 单据编号 = @dst;
SELECT 'line' AS t, id, 行号, 物料编码, 数量 FROM dbo.bl_pu_order WHERE 单据编号 = @dst;
SELECT 'status' AS t, panel_code, doc_no, shr FROM dbo.yj_doc_status WHERE doc_no = @dst;
