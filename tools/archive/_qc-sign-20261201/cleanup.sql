SET NOCOUNT ON;
DECLARE @nos TABLE(n nvarchar(50));
INSERT INTO @nos VALUES (N'JJF-2026-12-0001'),(N'SCP-2026-12-0001'),(N'SCY-2026-12-0001'),(N'BHZ-2026-12-0001');
DELETE FROM qc_jjf_detail WHERE 单据编号 IN (SELECT n FROM @nos);
DELETE FROM qc_scp_detail WHERE 单据编号 IN (SELECT n FROM @nos);
DELETE FROM qc_scy_detail WHERE 单据编号 IN (SELECT n FROM @nos);
DELETE FROM qc_bhz_detail WHERE 单据编号 IN (SELECT n FROM @nos);
DELETE FROM qc_jjf WHERE 单据编号 IN (SELECT n FROM @nos);
DELETE FROM qc_scp WHERE 单据编号 IN (SELECT n FROM @nos);
DELETE FROM qc_scy WHERE 单据编号 IN (SELECT n FROM @nos);
DELETE FROM qc_bhz WHERE 单据编号 IN (SELECT n FROM @nos);
DELETE FROM yj_doc_status WHERE doc_no IN (SELECT n FROM @nos);
PRINT N'[cleanup] done';
SELECT 'left_head' t, (SELECT COUNT(*) FROM qc_jjf WHERE 单据编号 LIKE 'JJF-2026-12-%') + (SELECT COUNT(*) FROM qc_scp WHERE 单据编号 LIKE 'SCP-2026-12-%') + (SELECT COUNT(*) FROM qc_scy WHERE 单据编号 LIKE 'SCY-2026-12-%') + (SELECT COUNT(*) FROM qc_bhz WHERE 单据编号 LIKE 'BHZ-2026-12-%') c,
       'left_status' t2, (SELECT COUNT(*) FROM yj_doc_status WHERE doc_no LIKE '%-2026-12-%' AND doc_no IN (N'JJF-2026-12-0001',N'SCP-2026-12-0001',N'SCY-2026-12-0001',N'BHZ-2026-12-0001')) c2;
