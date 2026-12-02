SET NOCOUNT ON;
PRINT '--- yj_field 中 col 为 bit 的样本(按 yj_panel.head_table)---';
SELECT TOP 30 f.panel_code, f.col_name, f.label, f.data_type, f.place, f.hidden, f.visible
FROM yj_field f
JOIN yj_panel p ON p.panel_code = f.panel_code
JOIN sys.columns c ON c.object_id = OBJECT_ID(p.head_table) AND c.name = f.col_name
JOIN sys.types t ON t.user_type_id = c.user_type_id
WHERE t.name = 'bit'
ORDER BY f.panel_code;
PRINT '--- 上述若无输出:直接找 data_type=是否 且 col 为 bit ---';
SELECT TOP 20 f.panel_code, f.col_name, f.label, f.data_type FROM yj_field f WHERE f.data_type = N'是否' ORDER BY f.panel_code;
PRINT '--- 相关变更当前值非空单数 ---';
SELECT COUNT(*) AS has_rel_change FROM rd_change_head WHERE ISNULL(相关变更, N'') <> N'';
SELECT COUNT(*) AS total FROM rd_change_head;
