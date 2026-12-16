-- 仅限本次测试账套预览自动分配的占位，绝不执行通用清空，不回退号池。
SET NOCOUNT ON;
SET XACT_ABORT ON;
IF DB_NAME()<>N'HSDZ_MES_TEST' THROW 51000, N'仅适用于本机测试账套',1;
DECLARE @n nvarchar(60)=N'RO-2026-12-0001', @p varchar(30)='RD_RO_PROTECT';
BEGIN TRANSACTION;
IF (SELECT COUNT(*) FROM dbo.rd_ro_protect_head WITH(UPDLOCK,HOLDLOCK) WHERE [单据编号]=@n)<>1
 OR NOT EXISTS (SELECT 1 FROM dbo.rd_ro_protect_head WHERE [单据编号]=@n AND id=1
    AND asp_time1=CONVERT(datetime2(7),'2026-12-16T21:41:59.8262801',126)
    AND asp_user1=N'admin' AND asp_user2 IS NULL AND asp_time2 IS NULL AND asp_cancel='N'
    AND [样品配方1] IS NULL AND [样品信息1] IS NULL AND [测试要求] IS NULL)
 OR EXISTS (SELECT 1 FROM dbo.rd_ro_protect_detail WITH(UPDLOCK,HOLDLOCK) WHERE [单据编号]=@n)
 OR EXISTS (SELECT 1 FROM dbo.yj_form_approval WITH(UPDLOCK,HOLDLOCK) WHERE panel_code=@p AND form_no=@n)
 THROW 51000,N'预览单已变化，停止清理',1;
DELETE FROM dbo.yj_doc_status WHERE panel_code=@p AND doc_no=@n AND saved='Y' AND pending='N' AND shr IS NULL
 AND CONVERT(varchar(23),update_at,121)='2026-12-16 13:41:59.863';
IF @@ROWCOUNT<>1 THROW 51000,N'预览单状态已变化',1;
DELETE FROM dbo.rd_ro_protect_head WHERE id=1 AND [单据编号]=@n;
IF @@ROWCOUNT<>1 THROW 51000,N'预览单不唯一',1;
SELECT (SELECT COUNT(*) FROM dbo.rd_ro_protect_head WHERE [单据编号]=@n) AS heads,
       (SELECT COUNT(*) FROM dbo.rd_ro_protect_detail WHERE [单据编号]=@n) AS details,
       (SELECT COUNT(*) FROM dbo.yj_doc_status WHERE panel_code=@p AND doc_no=@n) AS statuses,
       (SELECT COUNT(*) FROM dbo.yj_form_approval WHERE panel_code=@p AND form_no=@n) AS trails;
COMMIT;
