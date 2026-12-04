SET NOCOUNT ON;
SELECT N'A cyx 2026-12-02 全天' AS k, user_name, panel_name, action_name, doc_no, ip, created_at
FROM dbo.yj_usage_log
WHERE user_name = N'cyx' AND created_at >= '2026-12-02 00:00' AND created_at < '2026-12-03 00:00'
ORDER BY created_at;
