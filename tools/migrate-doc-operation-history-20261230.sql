-- 原有操作日志只有成功动作。旧行保留原值，不根据账号和时间猜测失败操作的单号。
SET XACT_ABORT ON;
IF OBJECT_ID(N'dbo.yj_usage_log', N'U') IS NULL
    THROW 51000, N'缺少使用日志表，请检查使用日志基线', 1;

BEGIN TRANSACTION;
IF COL_LENGTH('dbo.yj_usage_log','panel_code') IS NULL
    ALTER TABLE dbo.yj_usage_log ADD panel_code nvarchar(100) NULL;
IF COL_LENGTH('dbo.yj_usage_log','action_result') IS NULL
    ALTER TABLE dbo.yj_usage_log ADD action_result varchar(12) NULL;
IF COL_LENGTH('dbo.yj_usage_log','failure_reason') IS NULL
    ALTER TABLE dbo.yj_usage_log ADD failure_reason nvarchar(500) NULL;

DECLARE @cols TABLE (col sysname, note nvarchar(200), typ sysname, bytes int);
INSERT INTO @cols VALUES
    ('panel_code', N'业务面板编码，与单据号共同定位操作记录', 'nvarchar', 200),
    ('action_result', N'操作结果，SUCCESS 为成功，FAILED 为失败，历史记录可为空', 'varchar', 12),
    ('failure_reason', N'操作失败时可向用户展示的原因，不含请求正文和异常堆栈', 'nvarchar', 1000);
DECLARE @id int=OBJECT_ID(N'dbo.yj_usage_log'), @col sysname, @note nvarchar(200);
IF EXISTS (SELECT 1 FROM @cols t WHERE NOT EXISTS (
    SELECT 1 FROM sys.columns c WHERE c.object_id=@id AND c.name=t.col
      AND TYPE_NAME(c.system_type_id)=t.typ AND c.max_length=t.bytes AND c.is_nullable=1))
    THROW 51001, N'使用日志列类型或长度不符合预期', 1;

WHILE EXISTS (SELECT 1 FROM @cols)
BEGIN
    SELECT TOP (1) @col=col, @note=note FROM @cols;
    IF NOT EXISTS (SELECT 1 FROM sys.extended_properties
        WHERE class=1 AND major_id=@id AND minor_id=COLUMNPROPERTY(@id,@col,'ColumnId') AND name='MS_Description')
        EXEC sys.sp_addextendedproperty 'MS_Description', @note, 'SCHEMA','dbo','TABLE','yj_usage_log','COLUMN',@col;
    DELETE FROM @cols WHERE col=@col;
END;
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id=@id AND name='ix_yj_usage_log_doc_no_created_at')
    EXEC sys.sp_executesql N'CREATE INDEX ix_yj_usage_log_doc_no_created_at
        ON dbo.yj_usage_log(doc_no,created_at DESC,id DESC) INCLUDE(panel_code,panel_name,event_type,action_name,action_result)
        WHERE doc_no IS NOT NULL';
COMMIT TRANSACTION;
