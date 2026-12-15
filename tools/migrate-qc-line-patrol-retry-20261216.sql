-- 手机巡线首存只认同一登录人、同一请求及内容。旧单保留空请求号。
SET XACT_ABORT ON;
SET ANSI_NULLS ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET QUOTED_IDENTIFIER ON;
SET ARITHABORT ON;
SET NUMERIC_ROUNDABORT OFF;
DECLARE @id int=OBJECT_ID(N'dbo.qc_line_patrol_head',N'U');
IF @id IS NULL
BEGIN
    PRINT N'本账套没有成型巡线面板，跳过';
    RETURN;
END;
BEGIN TRANSACTION;
IF COL_LENGTH('dbo.qc_line_patrol_head','mobile_request_id') IS NULL
    ALTER TABLE dbo.qc_line_patrol_head ADD mobile_request_id uniqueidentifier NULL;
IF COL_LENGTH('dbo.qc_line_patrol_head','mobile_payload_hash') IS NULL
    ALTER TABLE dbo.qc_line_patrol_head ADD mobile_payload_hash char(64) NULL;
IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=@id AND name='uq_qc_line_patrol_head_mobile_request')
    EXEC sp_executesql N'CREATE UNIQUE INDEX uq_qc_line_patrol_head_mobile_request
        ON dbo.qc_line_patrol_head(asp_user1,mobile_request_id) WHERE mobile_request_id IS NOT NULL';
DECLARE @col sysname=N'mobile_request_id',@note nvarchar(100)=N'手机巡线首次保存的唯一请求号';
WHILE @col IS NOT NULL
BEGIN
    IF EXISTS(SELECT 1 FROM sys.extended_properties WHERE class=1 AND major_id=@id
        AND minor_id=COLUMNPROPERTY(@id,@col,'ColumnId') AND name=N'MS_Description')
        EXEC sys.sp_updateextendedproperty N'MS_Description',@note,N'SCHEMA',N'dbo',N'TABLE',N'qc_line_patrol_head',N'COLUMN',@col;
    ELSE
        EXEC sys.sp_addextendedproperty N'MS_Description',@note,N'SCHEMA',N'dbo',N'TABLE',N'qc_line_patrol_head',N'COLUMN',@col;
    SET @col=CASE WHEN @col=N'mobile_request_id' THEN N'mobile_payload_hash' END;
    SET @note=N'手机巡线首次提交内容摘要';
END;
IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=@id AND name='uq_qc_line_patrol_head_mobile_request'
        AND is_unique=1 AND has_filter=1 AND is_disabled=0)
    THROW 51003,N'手机巡线请求索引校验失败',1;
COMMIT TRANSACTION;
