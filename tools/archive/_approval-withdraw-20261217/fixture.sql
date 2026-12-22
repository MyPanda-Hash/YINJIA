-- 仅供本机测试界面使用。通过参数 @cleanup=0 放置唯一草稿，@cleanup=1 清理本次单据。
SET XACT_ABORT ON;
IF DB_NAME() <> N'HSDZ_MES_TEST' THROW 51000, N'仅限测试库', 1;
DECLARE @no nvarchar(60) = N'RO-WD-20261217-1607', @panel nvarchar(40) = N'RD_RO_PROTECT';
BEGIN TRAN;
IF @cleanup = 0
BEGIN
    IF EXISTS (SELECT 1 FROM rd_ro_protect_head WITH (UPDLOCK,HOLDLOCK))
        OR EXISTS (SELECT 1 FROM rd_ro_protect_detail)
        OR EXISTS (SELECT 1 FROM yj_doc_status WHERE panel_code=@panel)
        OR EXISTS (SELECT 1 FROM yj_form_approval WHERE panel_code=@panel)
        THROW 51001, N'仅允许空面板', 1;
    INSERT rd_ro_protect_head(单据编号,单据日期,文档编号,测试主题,asp_user1,asp_time1,asp_cancel)
        VALUES (@no, CONVERT(nvarchar(10),GETDATE(),23), N'WD-TEST-1607', N'撤回验证 A', N'admin', GETDATE(), 'N');
    INSERT yj_doc_status(panel_code,doc_no,saved) VALUES (@panel,@no,'Y');
END
ELSE IF @cleanup = 1
BEGIN
    IF NOT EXISTS (SELECT 1 FROM rd_ro_protect_head WHERE 单据编号=@no AND 文档编号=N'WD-TEST-1607'
                     AND asp_user1=N'admin' AND 测试主题 IN (N'撤回验证 A', N'撤回验证 B'))
        OR EXISTS (SELECT 1 FROM yj_form_approval WHERE panel_code=@panel AND form_no=@no
                     AND (operator<>N'admin' OR action NOT IN ('SUBMIT','WITHDRAW')))
        THROW 51002, N'测试单据身份不符', 1;
    DELETE FROM yj_form_approval WHERE panel_code=@panel AND form_no=@no;
    DELETE FROM yj_doc_status WHERE panel_code=@panel AND doc_no=@no;
    DELETE FROM rd_ro_protect_detail WHERE 单据编号=@no;
    DELETE FROM rd_ro_protect_head WHERE 单据编号=@no AND 文档编号=N'WD-TEST-1607';
END;
COMMIT;
SELECT (SELECT COUNT(*) FROM rd_ro_protect_head WHERE 单据编号=@no) AS heads,
       (SELECT COUNT(*) FROM rd_ro_protect_detail WHERE 单据编号=@no) AS lines,
       (SELECT COUNT(*) FROM yj_doc_status WHERE panel_code=@panel AND doc_no=@no) AS states,
       (SELECT COUNT(*) FROM yj_form_approval WHERE panel_code=@panel AND form_no=@no) AS trails;
