SET NOCOUNT ON;
PRINT '--- paper depts ---';
SELECT 部门 FROM yj_change_dept GROUP BY 部门, sort ORDER BY MIN(sort), 部门;
PRINT '--- pairs (DISTINCT + ORDER BY sort) ---';
SELECT DISTINCT u.username AS username, c.部门 AS dept, c.sort AS sortKey
FROM yj_user u JOIN yj_change_dept c ON c.dept_id = u.dept_id
WHERE ISNULL(u.enabled,'1') = '1'
ORDER BY c.sort, c.部门;
PRINT '--- 抽查:陈秀丽(cp) 的部门 ---';
SELECT DISTINCT c.部门 FROM yj_user u JOIN yj_change_dept c ON c.dept_id = u.dept_id WHERE u.username = N'cp';
PRINT '--- 抽查:admin 的部门(应为 0 行) ---';
SELECT DISTINCT c.部门 FROM yj_user u JOIN yj_change_dept c ON c.dept_id = u.dept_id WHERE u.username = N'admin';
