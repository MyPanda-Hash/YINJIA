/* 试验 2(只读):验证“按 cksh 现算 ckgl 目标权限”的完整 SQL */
SET NOCOUNT ON;
DECLARE @cksh int = (SELECT id FROM dbo.yj_role WHERE role_code = N'cksh');

IF OBJECT_ID('tempdb..#wh_src') IS NOT NULL DROP TABLE #wh_src;

;WITH w AS (
    SELECT DISTINCT
           RTRIM(s.panel_code) AS panel_code,
           LTRIM(RTRIM(n.c.value('.', 'nvarchar(200)'))) AS word
    FROM (SELECT panel_code, perms FROM dbo.yj_role_panel WHERE role_id = @cksh) s
    CROSS APPLY (SELECT CAST('<w>' + REPLACE(ISNULL(s.perms, N''), N',', N'</w><w>') + N'</w>' AS xml) AS x) q
    CROSS APPLY q.x.nodes('/w') n(c)
)
SELECT panel_code,
       ISNULL(STUFF((SELECT N',' + x.word
                       FROM w x
                      WHERE x.panel_code = w0.panel_code
                        AND x.word <> N''
                        AND x.word NOT IN (N'audit', N'selfaudit')
                      ORDER BY CASE x.word
                                 WHEN N'view' THEN 1 WHEN N'query' THEN 2 WHEN N'add' THEN 3
                                 WHEN N'modify' THEN 4 WHEN N'modlog' THEN 5 WHEN N'del' THEN 6
                                 WHEN N'export' THEN 7 WHEN N'print' THEN 8 WHEN N'audit' THEN 9
                                 WHEN N'field' THEN 10 WHEN N'warn' THEN 11 WHEN N'selfaudit' THEN 12
                                 WHEN N'specapprove' THEN 13 WHEN N'save' THEN 14 WHEN N'create' THEN 15
                                 WHEN N'pick' THEN 16 WHEN N'submit' THEN 17 WHEN N'report' THEN 18
                                 WHEN N'entry' THEN 19 WHEN N'confirm' THEN 20 WHEN N'config' THEN 21
                                 WHEN N'supplier' THEN 22 ELSE 99 END
                      FOR XML PATH(''), TYPE).value('.', 'nvarchar(max)'), 1, 1, N''), N'') AS perms,
       CAST('N' AS char(1)) AS can_approve
INTO #wh_src
FROM (SELECT DISTINCT panel_code FROM w) w0;

SELECT COUNT(*) AS n_src FROM #wh_src;
SELECT panel_code, perms FROM #wh_src WHERE panel_code IN
  (N'QC_RECV', N'REGION', N'WLBOM', N'SUPPLIER_ACCOUNT', N'SUPPLIER_PU_ORDER', N'MIX_SCAN', N'MOBILE_PICK', N'PRINT_STATION', N'DASHBOARD')
 ORDER BY panel_code;
/* 与 ckgl 现值对比:列出需要变的行数 */
DECLARE @ckgl int = (SELECT id FROM dbo.yj_role WHERE role_code = N'ckgl');
SELECT SUM(CASE WHEN rp.panel_code IS NULL THEN 1 ELSE 0 END) AS to_insert,
       SUM(CASE WHEN rp.panel_code IS NOT NULL AND (ISNULL(rp.perms,N'') <> s.perms OR rp.can_approve <> N'N') THEN 1 ELSE 0 END) AS to_update,
       SUM(CASE WHEN rp.panel_code IS NOT NULL AND ISNULL(rp.perms,N'') = s.perms AND rp.can_approve = N'N' THEN 1 ELSE 0 END) AS unchanged
  FROM #wh_src s LEFT JOIN dbo.yj_role_panel rp ON RTRIM(rp.panel_code) = s.panel_code AND rp.role_id = @ckgl;
SELECT COUNT(*) AS to_delete FROM dbo.yj_role_panel rp
 WHERE rp.role_id = @ckgl AND NOT EXISTS (SELECT 1 FROM #wh_src s WHERE s.panel_code = RTRIM(rp.panel_code));
