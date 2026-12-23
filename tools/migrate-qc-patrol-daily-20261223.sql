-- 同日共用一张巡线单，每条实测单独防重。既有表头的首存回执继续兼容。
SET XACT_ABORT ON;
SET ANSI_NULLS ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET QUOTED_IDENTIFIER ON;
SET ARITHABORT ON;
SET NUMERIC_ROUNDABORT OFF;
DECLARE @detail int=OBJECT_ID(N'dbo.qc_line_patrol_detail',N'U');
IF @detail IS NULL AND OBJECT_ID(N'dbo.qc_line_patrol_head',N'U') IS NULL
BEGIN
    PRINT N'本账套无巡线检验，跳过';
    RETURN;
END;
IF @detail IS NULL OR COL_LENGTH('dbo.qc_line_patrol_head','mobile_request_id') IS NULL
    THROW 51001,N'巡线头行表或原首存回执缺失',1;
BEGIN TRANSACTION;
IF COL_LENGTH('dbo.qc_line_patrol_detail','mobile_request_id') IS NULL
    ALTER TABLE dbo.qc_line_patrol_detail ADD mobile_request_id uniqueidentifier NULL;
IF COL_LENGTH('dbo.qc_line_patrol_detail','mobile_payload_hash') IS NULL
    ALTER TABLE dbo.qc_line_patrol_detail ADD mobile_payload_hash char(64) NULL;
IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=@detail AND name='uq_qc_line_patrol_detail_mobile_request')
    EXEC sys.sp_executesql N'CREATE UNIQUE INDEX uq_qc_line_patrol_detail_mobile_request
        ON dbo.qc_line_patrol_detail(asp_user1,mobile_request_id) WHERE mobile_request_id IS NOT NULL';
IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID('dbo.qc_line_patrol_head') AND name='ix_qc_line_patrol_head_day')
    CREATE INDEX ix_qc_line_patrol_head_day ON dbo.qc_line_patrol_head(单据日期) INCLUDE(单据编号,asp_cancel);
DECLARE @column sysname=N'mobile_request_id', @note nvarchar(100)=N'手机巡线单次实测请求号，同一录入人重试不重复追加';
WHILE @column IS NOT NULL
BEGIN
    IF NOT EXISTS(SELECT 1 FROM sys.extended_properties WHERE class=1 AND major_id=@detail
        AND minor_id=COLUMNPROPERTY(@detail,@column,'ColumnId') AND name='MS_Description')
        EXEC sys.sp_addextendedproperty N'MS_Description',@note,N'SCHEMA',N'dbo',N'TABLE',N'qc_line_patrol_detail',N'COLUMN',@column;
    SET @column=CASE WHEN @column=N'mobile_request_id' THEN N'mobile_payload_hash' END;
    SET @note=N'巡线工单行、工艺版本和本次实测内容摘要';
END;
IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=@detail AND name='uq_qc_line_patrol_detail_mobile_request'
    AND is_unique=1 AND has_filter=1 AND is_disabled=0) OR ISNULL(COL_LENGTH('dbo.qc_line_patrol_detail','mobile_payload_hash'),0)<>64
    THROW 51002,N'巡线明细回执校验失败',1;
COMMIT;

