-- 手机报工请求与原单绑定。兼容早期三列表，升级时保留回执和原始审计空值。
SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF OBJECT_ID(N'dbo.wo_report_request', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.wo_report_request (
        username nvarchar(128) NOT NULL,
        request_id uniqueidentifier NOT NULL,
        doc_no nvarchar(100) NOT NULL,
        CONSTRAINT pk_wo_report_request PRIMARY KEY (username, request_id)
    );
END;
IF COL_LENGTH('dbo.wo_report_request','payload_hash') IS NULL
    ALTER TABLE dbo.wo_report_request ADD payload_hash char(64) NULL;
IF COL_LENGTH('dbo.wo_report_request','asp_user1') IS NULL
    ALTER TABLE dbo.wo_report_request ADD asp_user1 nvarchar(50) NULL;
IF COL_LENGTH('dbo.wo_report_request','asp_user2') IS NULL
    ALTER TABLE dbo.wo_report_request ADD asp_user2 nvarchar(50) NULL;
IF COL_LENGTH('dbo.wo_report_request','asp_time1') IS NULL
    ALTER TABLE dbo.wo_report_request ADD asp_time1 datetime2 NULL;
IF COL_LENGTH('dbo.wo_report_request','asp_time2') IS NULL
    ALTER TABLE dbo.wo_report_request ADD asp_time2 datetime2 NULL;
IF COL_LENGTH('dbo.wo_report_request','asp_cancel') IS NULL
    ALTER TABLE dbo.wo_report_request ADD asp_cancel nvarchar(1) NOT NULL
        CONSTRAINT df_wo_report_request_asp_cancel DEFAULT N'N' WITH VALUES;

DECLARE @id int = OBJECT_ID(N'dbo.wo_report_request');
IF NOT EXISTS (SELECT 1 FROM sys.indexes i WHERE i.object_id=@id AND i.is_primary_key=1
    AND INDEX_COL('dbo.wo_report_request',i.index_id,1)='username'
    AND INDEX_COL('dbo.wo_report_request',i.index_id,2)='request_id'
    AND INDEX_COL('dbo.wo_report_request',i.index_id,3) IS NULL)
    THROW 51001,N'报工请求表主键与预期不符，请先核对结构',1;
DECLARE @notes TABLE (col sysname NOT NULL PRIMARY KEY, note nvarchar(160) NOT NULL);
INSERT @notes VALUES
    (N'',N'手机工序报工请求与报工单对应关系'),
    (N'username',N'登录账号'),(N'request_id',N'本次提交唯一标识'),(N'doc_no',N'首次生效的报工单号'),
    (N'payload_hash',N'工单行、工序及报工内容的摘要，用于校验重试'),
    (N'asp_user1',N'创建人'),(N'asp_time1',N'创建时间'),
    (N'asp_user2',N'最后修改人'),(N'asp_time2',N'最后修改时间'),(N'asp_cancel',N'作废标志');
DECLARE @col sysname,@note nvarchar(160),@kind sysname,@name sysname,@minor int;
WHILE EXISTS (SELECT 1 FROM @notes)
BEGIN
    SELECT TOP 1 @col=col,@note=note FROM @notes ORDER BY col;
    SET @name=NULLIF(@col,N'');
    SET @kind=CASE WHEN @name IS NULL THEN NULL ELSE N'COLUMN' END;
    SET @minor=CASE WHEN @name IS NULL THEN 0 ELSE COLUMNPROPERTY(@id,@name,'ColumnId') END;
    IF @minor IS NULL THROW 51002,N'报工请求表缺少必要字段',1;
    IF EXISTS (SELECT 1 FROM sys.extended_properties WHERE class=1 AND major_id=@id AND minor_id=@minor AND name=N'MS_Description')
        EXEC sys.sp_updateextendedproperty N'MS_Description',@note,N'SCHEMA',N'dbo',N'TABLE',N'wo_report_request',@kind,@name;
    ELSE
        EXEC sys.sp_addextendedproperty N'MS_Description',@note,N'SCHEMA',N'dbo',N'TABLE',N'wo_report_request',@kind,@name;
    DELETE FROM @notes WHERE col=@col;
END;
COMMIT TRANSACTION;
