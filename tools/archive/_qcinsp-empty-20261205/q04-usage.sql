SET NOCOUNT ON;
SELECT N'按单号' AS k, user_name, real_name, event_type, panel_name, action_name, doc_no, ip, created_at
FROM dbo.yj_usage_log
WHERE doc_no IN (N'IJ-2026-11-0005', N'IJ-2026-12-0002', N'SL-2026-11-0011', N'SL-2026-12-0023')
ORDER BY created_at;

SELECT N'12-02 13:40~13:52' AS k, user_name, real_name, event_type, panel_name, action_name, doc_no, ip, created_at
FROM dbo.yj_usage_log
WHERE created_at BETWEEN '2026-12-02 13:40:00' AND '2026-12-02 13:52:00'
ORDER BY created_at;

SELECT N'12-03 14:22~14:35' AS k, user_name, real_name, event_type, panel_name, action_name, doc_no, ip, created_at
FROM dbo.yj_usage_log
WHERE created_at BETWEEN '2026-12-03 14:22:00' AND '2026-12-03 14:35:00'
ORDER BY created_at;
