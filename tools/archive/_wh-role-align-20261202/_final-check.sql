SET NOCOUNT ON;
SELECT r.role_code, COUNT(*) AS panels, SUM(CASE WHEN rp.can_approve='Y' THEN 1 ELSE 0 END) AS approve_rows
  FROM yj_role r LEFT JOIN yj_role_panel rp ON rp.role_id=r.id
 WHERE r.role_code IN ('ckgl','cksh') GROUP BY r.role_code;
SELECT u.username, u.real_name, u.enabled, r.role_name
  FROM yj_user u JOIN yj_role r ON r.id=u.role_id
 WHERE r.role_code='ckgl' ORDER BY u.id;
SELECT RTRIM(a.panel_code) AS panel_code, a.perms AS ckgl, b.perms AS cksh
  FROM yj_role_panel a JOIN yj_role_panel b ON RTRIM(b.panel_code)=RTRIM(a.panel_code) AND b.role_id=(SELECT id FROM yj_role WHERE role_code='cksh')
 WHERE a.role_id=(SELECT id FROM yj_role WHERE role_code='ckgl')
   AND RTRIM(a.panel_code) IN ('MOBILE_PICK','MOBILE_PICK_CREATE','MOBILE_RETURN','MOBILE_REPORT','MIX_SCAN','OTHER_OUT','MATERIAL_RET','PRINT_STATION')
 ORDER BY panel_code;
