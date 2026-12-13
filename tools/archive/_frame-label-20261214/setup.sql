SET XACT_ABORT ON;
IF DB_NAME()<>N'HSDZ_MES_TEST' THROW 51000,N'仅限测试库',1;
BEGIN TRANSACTION;
DECLARE @wo nvarchar(60)=N'GD-2026-12-0017';
IF NOT EXISTS (SELECT 1 FROM dbo.plang WHERE pl_no=@wo AND pl_xc=1 AND dm=N'A-32-32' AND ISNULL(asp_cancel,'N')<>'Y')
    THROW 51000,N'找不到测试工单行',1;
IF EXISTS (SELECT 1 FROM dbo.wo_mixing_list WHERE 单据编号 LIKE N'PL-FRAME-1214-%')
    THROW 51000,N'已准备测试混料单',1;
DECLARE @d nvarchar(8)=CONVERT(char(8),DATEADD(day,-1,DATEADD(hour,8,SYSUTCDATETIME())),112);
INSERT dbo.wo_mixing_list(单据编号,工单号,工单行号,配料批次号,物料编号,实际用量,标记,确认人,asp_user1,asp_time1,asp_cancel)
SELECT N'PL-FRAME-1214-'+n,@wo,1,@d+batch,N'FRAME-QA',12.5,N'Y',N'frame-qa',N'frame-qa',GETDATE(),N'N'
FROM (VALUES (N'A',N'91'),(N'B',N'92'),(N'C',N'91')) runs(n,batch);
COMMIT;
