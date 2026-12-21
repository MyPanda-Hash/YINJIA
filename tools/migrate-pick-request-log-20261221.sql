-- 车间结束请领和恢复请领按工单行追加，历史单据不补写，不改变实发量。
IF DB_NAME() = N'master' USE HSDZ_MES;
GO
SET NOCOUNT ON;
SET XACT_ABORT ON;
IF DB_NAME() NOT IN (N'HSDZ_MES', N'HSDZ_MES_TEST')
    THROW 51000, N'请在 MES 正式或测试账套执行', 1;
BEGIN TRANSACTION;
IF OBJECT_ID(N'dbo.wo_pick_request_log',N'U') IS NULL
BEGIN
    CREATE TABLE dbo.wo_pick_request_log (
        id bigint IDENTITY(1,1) NOT NULL CONSTRAINT pk_wo_pick_request_log PRIMARY KEY,
        工单行id int NOT NULL,
        工单号 nvarchar(80) NOT NULL,
        工单行号 int NOT NULL,
        停止请领 bit NOT NULL,
        asp_user1 nvarchar(50) NOT NULL, asp_time1 datetime2 NOT NULL,
        asp_user2 nvarchar(50) NULL, asp_time2 datetime2 NULL,
        asp_cancel nvarchar(1) NOT NULL CONSTRAINT df_wo_pick_request_log_cancel DEFAULT N'N'
    );
    CREATE INDEX ix_wo_pick_request_log_row ON dbo.wo_pick_request_log(工单行id, id DESC)
        INCLUDE (停止请领,asp_user1,asp_time1,asp_cancel);
END;
DECLARE @notes TABLE (col sysname NULL, note nvarchar(200));
INSERT @notes VALUES
(NULL,N'生产工单行请领结束与恢复记录，按最新有效记录判断车间是否继续请领'),
(N'id',N'请领操作流水号'),
(N'工单行id',N'生产工单行主键，关联 plang.id'),
(N'工单号',N'操作时的工单号'),
(N'工单行号',N'操作时的工单行号'),
(N'停止请领',N'1 表示不再新增请领，0 表示恢复请领'),
(N'asp_user1',N'操作账号'),
(N'asp_time1',N'操作时间'),
(N'asp_user2',N'最后修改账号'),
(N'asp_time2',N'最后修改时间'),
(N'asp_cancel',N'作废标记，Y 表示已作废，N 表示有效');
DECLARE @col sysname, @note nvarchar(200), @kind sysname;
DECLARE notes CURSOR LOCAL FAST_FORWARD FOR SELECT col,note FROM @notes;
OPEN notes;
FETCH NEXT FROM notes INTO @col,@note;
WHILE @@FETCH_STATUS=0
BEGIN
    SET @kind=CASE WHEN @col IS NOT NULL THEN N'COLUMN' END;
    IF NOT EXISTS (SELECT 1 FROM sys.extended_properties WHERE class=1
        AND major_id=OBJECT_ID(N'dbo.wo_pick_request_log')
        AND minor_id=ISNULL(COLUMNPROPERTY(OBJECT_ID(N'dbo.wo_pick_request_log'),@col,'ColumnId'),0)
        AND name=N'MS_Description')
        EXEC sys.sp_addextendedproperty N'MS_Description',@note,N'SCHEMA',N'dbo',N'TABLE',N'wo_pick_request_log',@kind,@col;
    FETCH NEXT FROM notes INTO @col,@note;
END;
CLOSE notes;
DEALLOCATE notes;
IF COL_LENGTH(N'dbo.wo_pick_request_log',N'停止请领') IS NULL
   OR NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.wo_pick_request_log')
                  AND name=N'ix_wo_pick_request_log_row')
    THROW 51001,N'工单请领操作记录或按行查询索引缺失',1;
COMMIT;
PRINT N'工单请领记录校验通过';
