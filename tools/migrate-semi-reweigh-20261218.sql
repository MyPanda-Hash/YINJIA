-- 一锅一件。逐秤净重先按 PL 记录号暂存，整锅确认时才关联唯一的半成品标识卡。
-- 不回填旧件，也不对旧记录推测复称次数。
IF DB_NAME() = N'master' USE HSDZ_MES;
GO
SET NOCOUNT ON;
SET XACT_ABORT ON;
IF DB_NAME() NOT IN (N'HSDZ_MES', N'HSDZ_MES_TEST')
    THROW 51000, N'请在 MES 正式或测试账套执行', 1;
IF OBJECT_ID(N'dbo.wo_semi_print',N'U') IS NULL
BEGIN
    PRINT N'没有半成品打印表，跳过复称流水';
    RETURN;
END;
BEGIN TRANSACTION;
IF OBJECT_ID(N'dbo.wo_semi_weigh', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.wo_semi_weigh (
        id bigint IDENTITY(1,1) NOT NULL CONSTRAINT pk_wo_semi_weigh PRIMARY KEY,
        混料单号 nvarchar(60) NOT NULL,
        重量 decimal(18,4) NOT NULL,
        请求号 nvarchar(80) NOT NULL,
        半成品件id bigint NULL REFERENCES dbo.wo_semi_print(id),
        asp_user1 nvarchar(50) NOT NULL, asp_time1 datetime2 NOT NULL,
        asp_user2 nvarchar(50) NULL, asp_time2 datetime2 NULL,
        asp_cancel nvarchar(1) NOT NULL CONSTRAINT df_wo_semi_weigh_cancel DEFAULT N'N',
        CONSTRAINT ck_wo_semi_weigh_weight CHECK (重量 > 0),
        CONSTRAINT uq_wo_semi_weigh_request UNIQUE (请求号)
    );
    -- 按单据读取有效秤次和校验末秤，每次追加、撤回、提交均使用。
    CREATE INDEX ix_wo_semi_weigh_doc ON dbo.wo_semi_weigh(混料单号,asp_cancel,id);
END;

DECLARE @notes TABLE (col sysname NULL, note nvarchar(200));
INSERT @notes VALUES
(NULL,N'混料成品分次复称流水，按锅累计，包含已撤回记录'),
(N'id',N'复称流水主键，按升序还原称重顺序'),
(N'混料单号',N'本锅混料记录的 PL 单据编号'),
(N'重量',N'本次电子秤净重，单位为千克'),
(N'请求号',N'单次复称唯一请求号，防止网络重试时重复计重'),
(N'半成品件id',N'整锅确认后关联半成品打印记录主键，未确认时为空'),
(N'asp_user1',N'称重账号'),
(N'asp_time1',N'称重时间'),
(N'asp_user2',N'最后确认或撤回账号'),
(N'asp_time2',N'最后确认或撤回时间'),
(N'asp_cancel',N'撤回标记，Y 表示已撤回，N 表示有效');
DECLARE @col sysname, @note nvarchar(200), @kind sysname;
DECLARE notes CURSOR LOCAL FAST_FORWARD FOR SELECT col,note FROM @notes;
OPEN notes;
FETCH NEXT FROM notes INTO @col,@note;
WHILE @@FETCH_STATUS=0
BEGIN
    SET @kind=CASE WHEN @col IS NOT NULL THEN N'COLUMN' END;
    IF NOT EXISTS (SELECT 1 FROM sys.extended_properties WHERE class=1
        AND major_id=OBJECT_ID(N'dbo.wo_semi_weigh')
        AND minor_id=ISNULL(COLUMNPROPERTY(OBJECT_ID(N'dbo.wo_semi_weigh'),@col,'ColumnId'),0)
        AND name=N'MS_Description')
        EXEC sys.sp_addextendedproperty N'MS_Description',@note,N'SCHEMA',N'dbo',N'TABLE',N'wo_semi_weigh',@kind,@col;
    FETCH NEXT FROM notes INTO @col,@note;
END;
CLOSE notes;
DEALLOCATE notes;
COMMIT;
GO
IF OBJECT_ID(N'dbo.wo_semi_print',N'U') IS NOT NULL
BEGIN
    IF COL_LENGTH(N'dbo.wo_semi_weigh',N'半成品件id') IS NULL
       OR COL_LENGTH(N'dbo.wo_semi_weigh',N'重量') IS NULL
       OR NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.wo_semi_weigh')
                      AND name=N'uq_wo_semi_weigh_request' AND is_unique=1)
        THROW 51001,N'复称流水或请求号防重索引缺失',1;
    PRINT N'复称流水校验通过';
END;
