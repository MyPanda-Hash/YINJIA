/* ============================================================
   migrate-pu-print-merge-batch-20261215.sql — 2026-12-15
   采购订单报表打印记录(送货单)加「合并批次」列

   背景(用户口径 2026-12-15 第二轮):
     「合单后的一批单要可以一起打印材料码」
   「合单送货单」一次落**N 张**报表打印记录(每张采购订单各一份无金额记录 MP-…),
   纸上却是一张合并送货单 —— 历史送货单打印页按 MP 单号逐张列,没法"这一批一起打码"。
   ⇒ 合单时给这 N 张记录写同一个批次号,页面据此成组多选、一次给整批打材料码。

   口径:
     · 只加 1 列 `合并批次` nvarchar(40) NULL(历史记录留空,不猜、不回填);
     · 合单时由 PuPrintService.printMerged 生成 `MB-yyyyMMddHHmmss-NN` 写入;
     · 非合单(单张打印)恒为空。

   幂等:COL_LENGTH + MS_Description 双守卫;末尾三态自检。
   **两个账套都要执行**。
   ============================================================ */
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

IF DB_NAME() NOT IN (N'HSDZ_MES', N'HSDZ_MES_TEST')
BEGIN
    THROW 51100, N'请显式选择 HSDZ_MES 或 HSDZ_MES_TEST,禁止在其他数据库执行。', 1;
END
GO

IF OBJECT_ID(N'dbo.bd_pu_print', N'U') IS NULL
BEGIN
    THROW 51101, N'bd_pu_print 不存在:本脚本只给报表打印记录加列,请先核对基线。', 1;
END
GO

IF COL_LENGTH(N'dbo.bd_pu_print', N'合并批次') IS NULL
BEGIN
    ALTER TABLE dbo.bd_pu_print ADD [合并批次] nvarchar(40) NULL;
    PRINT N'[OK] bd_pu_print 已加列 [合并批次]';
END
ELSE PRINT N'[SKIP] bd_pu_print.[合并批次] 已存在';
GO

/* 中文注明(表/列扩展属性,幂等) */
IF NOT EXISTS (SELECT 1 FROM sys.extended_properties
               WHERE major_id = OBJECT_ID(N'dbo.bd_pu_print') AND minor_id = 0 AND name = N'MS_Description')
    EXEC sys.sp_addextendedproperty N'MS_Description', N'采购订单报表打印记录(印刷记录):一次打印一份快照,可重打/作废',
        N'SCHEMA', N'dbo', N'TABLE', N'bd_pu_print';
GO
IF NOT EXISTS (SELECT 1 FROM sys.extended_properties
               WHERE major_id = OBJECT_ID(N'dbo.bd_pu_print')
                 AND minor_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.bd_pu_print'), N'合并批次', 'ColumnId')
                 AND name = N'MS_Description')
    EXEC sys.sp_addextendedproperty N'MS_Description', N'合并批次:合单送货单一次落 N 张记录共用同一个批次号(如 MB-20261215103000-1);单张打印为空',
        N'SCHEMA', N'dbo', N'TABLE', N'bd_pu_print', N'COLUMN', N'合并批次';
GO

/* 三态自检 */
DECLARE @hasCol int = CASE WHEN COL_LENGTH(N'dbo.bd_pu_print', N'合并批次') IS NULL THEN 0 ELSE 1 END;
DECLARE @hasCmt int = (SELECT COUNT(*) FROM sys.extended_properties
                       WHERE major_id = OBJECT_ID(N'dbo.bd_pu_print')
                         AND minor_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.bd_pu_print'), N'合并批次', 'ColumnId')
                         AND name = N'MS_Description');
IF @hasCol = 0
    THROW 51102, N'bd_pu_print.[合并批次] 仍不存在,加列失败。', 1;
IF @hasCmt = 0
    THROW 51103, N'bd_pu_print.[合并批次] 缺中文注明(MS_Description)。', 1;
PRINT N'[PASS] bd_pu_print.[合并批次] 就绪(1 列 + 中文注明)';
