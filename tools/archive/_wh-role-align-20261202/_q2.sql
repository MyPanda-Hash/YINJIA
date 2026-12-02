SELECT c.name, c.is_identity FROM sys.columns c WHERE c.object_id=OBJECT_ID('yj_role_panel');
SELECT COUNT(*) AS n, COUNT(DISTINCT CAST(role_id AS varchar(20))+RTRIM(panel_code)) AS nd FROM yj_role_panel;
SELECT r.role_code, COUNT(*) n FROM yj_role_panel rp JOIN yj_role r ON r.id=rp.role_id GROUP BY r.role_code ORDER BY n DESC;
