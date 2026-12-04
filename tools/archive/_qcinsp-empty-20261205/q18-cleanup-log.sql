SET NOCOUNT ON;
DELETE FROM dbo.yj_usage_log WHERE doc_no = N'IJ-2026-99-0001' AND panel_name = N'来料检验单';
PRINT N'usage_log 清理 ' + CAST(@@ROWCOUNT AS nvarchar(10));
SELECT (SELECT COUNT(*) FROM dbo.qc_insp WHERE 单据编号=N'IJ-2026-99-0001') AS 残留单头,
       (SELECT COUNT(*) FROM dbo.qc_insp_detail WHERE 单据编号=N'IJ-2026-99-0001') AS 残留明细,
       (SELECT COUNT(*) FROM dbo.yj_usage_log WHERE doc_no=N'IJ-2026-99-0001') AS 残留日志,
       (SELECT COUNT(*) FROM dbo.qc_insp) AS 测试库检验单总数;
