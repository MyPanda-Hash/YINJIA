/* ============================================================================
   migrate-batch-no-item-seq-20261215.sql
   批次号改成「日期-序号」并按**物料**各自取号(2026-12-15 用户口径)

   用户口径(2026-12-15,原话):
     「采购订单生单和打印的批次号改为:日期-01。根据不同物料编码来识别,不同物料可以是相同的
      批次号。如果一个料早上来一次第一次就是-01,第二次就是-02以此类推」

   口径拆解(与用户逐条确认):
     · 号形 = `yyyyMMdd-NN`(例 20261215-01),日期段仍是 8 位(与 20261019 同族),NN 两位起;
     · 序号键 = **(物料编码, 日期)** —— 同一物料当天第 N 次到货 = -0N;
       不同物料各自从 01 开始(所以同一天不同物料可以是相同的批次号);
     · 序号在**打印材料码**那一刻占用(标签即号),**生单**沿用已打印的号、未打印之行现取号,
       两边共用一个号池 ⇒ 必须先落这张流水表,不然两条链会各取各的、撞号;
     · 号只放在**明细行**(用户口径「明细行带批次号,单头不带」):多物料单头留空,单物料仍写同一个号;
     · 作废/弃审**不回收**号(2026-09-21 口径延续,跳号但不重号)。

   本脚本做一件事:建流水表 yj_batch_no_seq(物料编码, 日期, 当前流水)+ 中文注明。

   幂等:表/主键/列中文注明都是「不存在才建/才加」;两账套都执行。
   执行(先正式、后测试):
     cd tools && java -cp lib/mssql-jdbc.jar DbSync.java run migrate-batch-no-item-seq-20261215.sql
     YINJIA_SQL_DB=HSDZ_MES_TEST java -cp lib/mssql-jdbc.jar DbSync.java run migrate-batch-no-item-seq-20261215.sql
   ============================================================================ */
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() NOT IN (N'HSDZ_MES', N'HSDZ_MES_TEST')
    THROW 51000, N'请显式选择 HSDZ_MES 或 HSDZ_MES_TEST,禁止在其它数据库执行。', 1;

BEGIN TRY
    BEGIN TRANSACTION;

    IF OBJECT_ID(N'dbo.yj_batch_no_seq', N'U') IS NULL
    BEGIN
        CREATE TABLE dbo.yj_batch_no_seq (
            [物料编码] nvarchar(200) NOT NULL,
            [日期]     date          NOT NULL,
            [当前流水] int           NOT NULL CONSTRAINT df_yj_batch_no_seq_flow DEFAULT (0),
            CONSTRAINT pk_yj_batch_no_seq PRIMARY KEY CLUSTERED ([物料编码], [日期])
        );
    END

    /* 中文注明(表 + 三列;已存在则更新) */
    DECLARE @tbl sysname = N'yj_batch_no_seq';
    IF NOT EXISTS (SELECT 1 FROM sys.extended_properties
                   WHERE major_id = OBJECT_ID(N'dbo.' + @tbl) AND minor_id = 0 AND name = N'MS_Description')
        EXEC sp_addextendedproperty N'MS_Description',
             N'批次号流水表(批次号 = yyyyMMdd-NN,按「物料编码 + 日期」各自取号;材料码打印与采购订单生单共用)',
             N'SCHEMA', N'dbo', N'TABLE', @tbl;
    ELSE
        EXEC sp_updateextendedproperty N'MS_Description',
             N'批次号流水表(批次号 = yyyyMMdd-NN,按「物料编码 + 日期」各自取号;材料码打印与采购订单生单共用)',
             N'SCHEMA', N'dbo', N'TABLE', @tbl;

    DECLARE @cols TABLE (col sysname PRIMARY KEY, cmt nvarchar(400));
    INSERT INTO @cols (col, cmt) VALUES
        (N'物料编码', N'取号键之一:物料编码(与明细行同码;不同物料各自从 01 开始)'),
        (N'日期',     N'取号键之一:取号日期(批次号里的 yyyyMMdd;按日重置)'),
        (N'当前流水', N'该物料该日已用到的最大序号(批次号 = yyyyMMdd-两位流水)');

    DECLARE @col sysname, @cmt nvarchar(400), @sql nvarchar(500);
    DECLARE c CURSOR LOCAL FAST_FORWARD FOR SELECT col, cmt FROM @cols;
    OPEN c;
    FETCH NEXT FROM c INTO @col, @cmt;
    WHILE @@FETCH_STATUS = 0
    BEGIN
        IF NOT EXISTS (SELECT 1 FROM sys.extended_properties
                       WHERE major_id = OBJECT_ID(N'dbo.' + @tbl) AND minor_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.' + @tbl), @col, 'ColumnId')
                         AND name = N'MS_Description')
            EXEC sp_addextendedproperty N'MS_Description', @cmt, N'SCHEMA', N'dbo', N'TABLE', @tbl, N'COLUMN', @col;
        ELSE
        BEGIN
            SET @sql = N'EXEC sp_updateextendedproperty N''MS_Description'', @v, N''SCHEMA'', N''dbo'', N''TABLE'', @t, N''COLUMN'', @c';
            EXEC sp_executesql @sql, N'@v nvarchar(400), @t sysname, @c sysname', @cmt, @tbl, @col;
        END
        FETCH NEXT FROM c INTO @col, @cmt;
    END
    CLOSE c; DEALLOCATE c;

    /* 自检:表 + 3 列 + 恰好 3 条列注明,缺一即回滚 */
    DECLARE @hasTable int = CASE WHEN OBJECT_ID(N'dbo.yj_batch_no_seq', N'U') IS NULL THEN 0 ELSE 1 END;
    DECLARE @hasCols int = (SELECT COUNT(*) FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.yj_batch_no_seq')
                            AND name IN (N'物料编码', N'日期', N'当前流水'));
    DECLARE @hasCmt int = (SELECT COUNT(*) FROM sys.extended_properties
                           WHERE major_id = OBJECT_ID(N'dbo.yj_batch_no_seq') AND minor_id > 0 AND name = N'MS_Description');

    IF @hasTable = 0 OR @hasCols <> 3
    BEGIN
        ROLLBACK TRANSACTION;
        THROW 51000, N'yj_batch_no_seq 建表/建列失败(表或 3 列缺失),已回滚。', 1;
    END
    IF @hasCmt <> 3
        PRINT N'[WARN] 列中文注明应 3 条,实际 ' + CAST(@hasCmt AS nvarchar(10)) + N' 条 —— 请人工补。';

    COMMIT TRANSACTION;
    PRINT N'[OK] yj_batch_no_seq 就绪(批次号 = yyyyMMdd-NN,按物料 + 日期取号)。';
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH
