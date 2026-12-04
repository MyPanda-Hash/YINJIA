/* verify-wh-role-align.sql —— 仓库管理 = 仓库审核 − 审批/自审 的对齐核验(只读,任何账套可跑) */
SET NOCOUNT ON;
DECLARE @ckgl int = (SELECT id FROM dbo.yj_role WHERE role_code = N'ckgl');
DECLARE @cksh int = (SELECT id FROM dbo.yj_role WHERE role_code = N'cksh');

SELECT @ckgl AS ckgl_id, @cksh AS cksh_id,
       (SELECT COUNT(*) FROM dbo.yj_role_panel WHERE role_id = @ckgl) AS ckgl_panels,
       (SELECT COUNT(*) FROM dbo.yj_role_panel WHERE role_id = @cksh) AS cksh_panels,
       (SELECT COUNT(*) FROM dbo.yj_role_panel WHERE role_id = @ckgl AND can_approve <> N'N') AS ckgl_approve_rows,
       (SELECT COUNT(*) FROM dbo.yj_role_panel
         WHERE role_id = @ckgl
           AND (N',' + ISNULL(perms, N'') + N',' LIKE N'%,audit,%'
                OR N',' + ISNULL(perms, N'') + N',' LIKE N'%,selfaudit,%')) AS ckgl_audit_words;

/* 面板集合差异(两向都应 0) */
SELECT N'仅仓库管理有' AS side, RTRIM(panel_code) AS panel_code FROM dbo.yj_role_panel WHERE role_id = @ckgl
EXCEPT SELECT N'仅仓库管理有', RTRIM(panel_code) FROM dbo.yj_role_panel WHERE role_id = @cksh;
SELECT N'仅仓库审核有' AS side, RTRIM(panel_code) AS panel_code FROM dbo.yj_role_panel WHERE role_id = @cksh
EXCEPT SELECT N'仅仓库审核有', RTRIM(panel_code) FROM dbo.yj_role_panel WHERE role_id = @ckgl;

/* 逐张:剔除 audit/selfaudit 后两边词集合必须相同 */
;WITH ck AS (
    SELECT RTRIM(rp.panel_code) AS panel_code,
           LTRIM(RTRIM(n.c.value('.', 'nvarchar(200)'))) AS word
    FROM dbo.yj_role_panel rp
    CROSS APPLY (SELECT CAST('<w>' + REPLACE(ISNULL(rp.perms, N''), N',', N'</w><w>') + N'</w>' AS xml) AS x) q
    CROSS APPLY q.x.nodes('/w') n(c)
    WHERE rp.role_id = @ckgl
), cs AS (
    SELECT RTRIM(rp.panel_code) AS panel_code,
           LTRIM(RTRIM(n.c.value('.', 'nvarchar(200)'))) AS word
    FROM dbo.yj_role_panel rp
    CROSS APPLY (SELECT CAST('<w>' + REPLACE(ISNULL(rp.perms, N''), N',', N'</w><w>') + N'</w>' AS xml) AS x) q
    CROSS APPLY q.x.nodes('/w') n(c)
    WHERE rp.role_id = @cksh
)
SELECT COUNT(*) AS word_set_mismatch FROM (
    (SELECT panel_code, word FROM ck WHERE word <> N'' EXCEPT SELECT panel_code, word FROM cs WHERE word NOT IN (N'audit', N'selfaudit'))
    UNION ALL
    (SELECT panel_code, word FROM cs WHERE word <> N'' AND word NOT IN (N'audit', N'selfaudit') EXCEPT SELECT panel_code, word FROM ck)
) d;

/* 抽查:几张关键面板的两边权限词 */
SELECT RTRIM(c.panel_code) AS panel_code, c.perms AS ckgl_perms, s.perms AS cksh_perms, c.can_approve AS ckgl_approve
  FROM dbo.yj_role_panel c JOIN dbo.yj_role_panel s ON RTRIM(s.panel_code) = RTRIM(c.panel_code) AND s.role_id = @cksh
 WHERE c.role_id = @ckgl
   AND RTRIM(c.panel_code) IN (N'PURCHASE_IN', N'FINISH_IN', N'QC_RECV', N'QC_RETURN', N'MOBILE_PICK', N'MOBILE_REPORT',
                               N'SUPPLIER_ACCOUNT', N'SUPPLIER_PU_ORDER', N'PRINT_STATION', N'REGION', N'WLBOM', N'INSP_COMMISSION')
 ORDER BY panel_code;
