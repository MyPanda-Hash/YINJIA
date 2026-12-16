SET NOCOUNT ON;
DECLARE @curdb sysname = DB_NAME();
IF @curdb <> N'HSDZ_MES_TEST'
BEGIN
    RAISERROR(N'[BLOCK] 本清理脚本只允许在测试账套 HSDZ_MES_TEST 执行，当前=%s', 16, 1, @curdb);
    RETURN;
END
DECLARE @nos TABLE (n nvarchar(50));
INSERT INTO @nos (n) VALUES
    (N'SCP-2026-12-0001'), (N'BHC-2026-12-0001'), (N'BHZ-2026-12-0001'),
    (N'JJF-2026-12-0001'), (N'BHCP-2026-12-0001');

DELETE FROM qc_scp_detail   WHERE 单据编号 IN (SELECT n FROM @nos);
DELETE FROM qc_bhc_detail   WHERE 单据编号 IN (SELECT n FROM @nos);
DELETE FROM qc_bhc_cp_detail WHERE 单据编号 IN (SELECT n FROM @nos);
DELETE FROM qc_bhz_detail   WHERE 单据编号 IN (SELECT n FROM @nos);
DELETE FROM qc_jjf_detail   WHERE 单据编号 IN (SELECT n FROM @nos);
DELETE FROM qc_scp          WHERE 单据编号 IN (SELECT n FROM @nos);
DELETE FROM qc_bhc          WHERE 单据编号 IN (SELECT n FROM @nos);
DELETE FROM qc_bhc_cp       WHERE 单据编号 IN (SELECT n FROM @nos);
DELETE FROM qc_bhz          WHERE 单据编号 IN (SELECT n FROM @nos);
DELETE FROM qc_jjf          WHERE 单据编号 IN (SELECT n FROM @nos);
DELETE FROM yj_doc_status   WHERE doc_no IN (SELECT n FROM @nos);
DELETE FROM yj_form_approval WHERE form_no IN (SELECT n FROM @nos);

SELECT 'left_head' AS t,
       (SELECT COUNT(*) FROM qc_scp WHERE 单据编号 IN (SELECT n FROM @nos)) +
       (SELECT COUNT(*) FROM qc_bhc WHERE 单据编号 IN (SELECT n FROM @nos)) +
       (SELECT COUNT(*) FROM qc_bhc_cp WHERE 单据编号 IN (SELECT n FROM @nos)) +
       (SELECT COUNT(*) FROM qc_bhz WHERE 单据编号 IN (SELECT n FROM @nos)) +
       (SELECT COUNT(*) FROM qc_jjf WHERE 单据编号 IN (SELECT n FROM @nos)) AS c,
       'left_status' AS t2,
       (SELECT COUNT(*) FROM yj_doc_status WHERE doc_no IN (SELECT n FROM @nos)) AS c2;
GO
