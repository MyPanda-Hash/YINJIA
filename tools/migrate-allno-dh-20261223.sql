-- 外部开发样品号为账号-yyyy-MM-dd-序号，7 位账号即达 21 字符。
-- 与 rd_sample_ext_head/detail 的单据编号对齐。只放宽上限，保留索引和原值。
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET LOCK_TIMEOUT 5000;
DECLARE @bytes smallint, @nullable bit, @collation sysname;
SELECT @bytes = max_length, @nullable = is_nullable, @collation = collation_name
FROM sys.columns
WHERE object_id = OBJECT_ID(N'dbo.s_allno', N'U') AND name = N'dh'
  AND user_type_id = TYPE_ID(N'nvarchar') AND is_computed = 0;
IF @bytes IS NULL
    THROW 51000, 'Expected dbo.s_allno.dh nvarchar', 1;

IF @bytes BETWEEN 1 AND 99
BEGIN
    -- COLLATE 要求裸排序规则名，仅使用系统目录返回的名称。
    IF @collation IS NULL OR @collation LIKE N'%[^A-Za-z0-9_]%'
        THROW 51002, 'Unexpected collation for s_allno.dh', 1;
    DECLARE @ddl nvarchar(512) = N'ALTER TABLE dbo.s_allno ALTER COLUMN dh nvarchar(50) COLLATE '
        + @collation + CASE WHEN @nullable = 1 THEN N' NULL' ELSE N' NOT NULL' END;
    BEGIN TRANSACTION;
    EXEC sys.sp_executesql @ddl;
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.s_allno')
        AND name = N'dh' AND max_length = 100 AND is_nullable = @nullable AND collation_name = @collation)
        THROW 51001, 's_allno.dh verification failed', 1;
    COMMIT;
END;
SET LOCK_TIMEOUT -1;
SET XACT_ABORT OFF;
SET NOCOUNT OFF;
