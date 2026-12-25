-- 按工单行保留确认和取消记录，不修改历史工单数量。
SET XACT_ABORT ON;
IF OBJECT_ID(N'dbo.wo_force_close',N'U') IS NULL
BEGIN
 CREATE TABLE dbo.wo_force_close (
   id bigint IDENTITY PRIMARY KEY, 工单行id bigint NOT NULL, 工单号 nvarchar(100) NOT NULL, 工单行号 int NOT NULL,
   排产数量 decimal(28,8) NOT NULL, 入库数量 decimal(28,8) NOT NULL, 补产数量 decimal(28,8) NOT NULL,
   结案原因 nvarchar(200) NOT NULL, 取消原因 nvarchar(200) NULL,
   asp_user1 nvarchar(100) NOT NULL, asp_time1 datetime2 NOT NULL DEFAULT SYSDATETIME(),
   asp_user2 nvarchar(100) NULL, asp_time2 datetime2 NULL
 );
END
GO
IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID('dbo.wo_force_close') AND name='ux_wo_force_active')
 CREATE UNIQUE INDEX ux_wo_force_active ON dbo.wo_force_close(工单行id) WHERE asp_time2 IS NULL;
DECLARE @c sysname,@d nvarchar(200);
IF NOT EXISTS(SELECT 1 FROM sys.extended_properties WHERE major_id=OBJECT_ID('dbo.wo_force_close') AND minor_id=0 AND name='MS_Description')
 EXEC sys.sp_addextendedproperty 'MS_Description', N'生产工单强制结案记录（取消后保留数量快照）','SCHEMA','dbo','TABLE','wo_force_close';
DECLARE cols CURSOR LOCAL FAST_FORWARD FOR
 SELECT name, CASE name WHEN 'asp_user1' THEN N'确认人' WHEN 'asp_user2' THEN N'取消人' WHEN 'asp_time1' THEN N'确认时间'
 WHEN 'asp_time2' THEN N'取消时间，空表示生效中' WHEN 'id' THEN N'记录主键' ELSE N'确认时的'+name END
 FROM sys.columns c WHERE object_id=OBJECT_ID('dbo.wo_force_close')
 AND NOT EXISTS(SELECT 1 FROM sys.extended_properties WHERE major_id=c.object_id AND minor_id=c.column_id AND name='MS_Description');
OPEN cols; FETCH NEXT FROM cols INTO @c,@d;
WHILE @@FETCH_STATUS=0 BEGIN
 EXEC sys.sp_addextendedproperty 'MS_Description',@d,'SCHEMA','dbo','TABLE','wo_force_close','COLUMN',@c;
 FETCH NEXT FROM cols INTO @c,@d;
END
CLOSE cols; DEALLOCATE cols;
GO
CREATE OR ALTER TRIGGER dbo.trg_plang_ja_guard ON dbo.plang AFTER INSERT, UPDATE AS
BEGIN
 SET NOCOUNT ON;
 IF TRIGGER_NESTLEVEL(OBJECT_ID('dbo.trg_plang_ja_guard'))>1 RETURN;
 -- 生效中的人工确认仅允许先撤销记录再开单。无记录的外部误写继续回正。
 UPDATE p SET ja=CASE WHEN fc.id IS NULL THEN N'N' ELSE N'Y' END
 FROM dbo.plang p JOIN inserted i ON i.id=p.id
 LEFT JOIN dbo.wo_force_close fc ON fc.工单行id=p.id AND fc.asp_time2 IS NULL
 WHERE (fc.id IS NOT NULL AND ISNULL(p.ja,'N')<>'Y')
 OR (fc.id IS NULL AND p.ja IN ('T','Y') AND p.pl_no NOT LIKE N'GD2608%'
 AND NOT (ISNULL(p.pl_sl,0)>0 AND ISNULL(p.rk_sl,0)+(
 SELECT ISNULL(SUM(rc.pl_sl),0) FROM dbo.plang rc WHERE rc.是否补工单=N'Y'
 AND rc.补工单来源行id=p.id AND ISNULL(rc.asp_cancel,'N')<>'Y')>=p.pl_sl));
END
GO
