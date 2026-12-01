SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
IF DB_NAME() <> N'HSDZ_MES_TEST' BEGIN RAISERROR(N'只允许测试账套',16,1); RETURN; END

PRINT '=== 经手人编码:把「账号」也换成员工编码 ===';
UPDATE r
SET r.经手人编码 = e.员工编码
FROM dbo.bd_material_ret r
JOIN dbo.bs_emp e ON LTRIM(RTRIM(e.员工名称)) = LTRIM(RTRIM(r.领用人))
WHERE ISNULL(e.员工编码,N'') <> N''
  AND (ISNULL(r.经手人编码,N'') = N'' OR r.经手人编码 IN (SELECT username FROM dbo.yj_user));
PRINT N'  bd_material_ret:' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行';

UPDATE o
SET o.经手人编码 = e.员工编码
FROM dbo.bd_other_out o
JOIN dbo.bs_emp e ON LTRIM(RTRIM(e.员工名称)) = LTRIM(RTRIM(o.经手人))
WHERE ISNULL(e.员工编码,N'') <> N''
  AND (ISNULL(o.经手人编码,N'') = N'' OR o.经手人编码 IN (SELECT username FROM dbo.yj_user));
PRINT N'  bd_other_out:' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行';

PRINT '=== 生产退料单 退料部门(空的按台账/操作人组织架构部门补) ===';
UPDATE r
SET r.部门编码 = v.val,
    r.部门id = ISNULL((SELECT TOP 1 CAST(d.id AS nvarchar(20)) FROM dbo.yj_user u JOIN dbo.yj_dept d ON d.id=u.dept_id
                       WHERE u.real_name = r.领用人), r.部门id)
FROM dbo.bd_material_ret r
CROSS APPLY (SELECT TOP 1 CASE WHEN b.部门编码 IS NULL OR b.部门编码=N'' THEN d.dept_name ELSE b.部门编码 END AS val
             FROM dbo.wo_pick_doc w
             JOIN dbo.yj_user u ON u.username = w.asp_user1
             JOIN dbo.yj_dept d ON d.id = u.dept_id
             OUTER APPLY (SELECT TOP 1 x.部门编码 FROM dbo.bs_dept x
                          WHERE LTRIM(RTRIM(ISNULL(x.部门名称,N''))) = LTRIM(RTRIM(d.dept_name))
                            AND ISNULL(x.asp_cancel,'N')<>'Y'
                          ORDER BY CASE WHEN ISNULL(x.停用,0)=1 THEN 1 ELSE 0 END, x.id) b
             WHERE (N',' + REPLACE(ISNULL(w.退料单号,N''),N' ',N'') + N',') LIKE N'%,' + r.单据编号 + N',%'
             ORDER BY w.id DESC) v
WHERE ISNULL(r.部门编码,N'') = N'';
PRINT N'  按台账补:' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行';

UPDATE r
SET r.部门编码 = CASE WHEN b.部门编码 IS NULL OR b.部门编码=N'' THEN d.dept_name ELSE b.部门编码 END
FROM dbo.bd_material_ret r
JOIN dbo.yj_user u ON u.real_name = r.领用人
JOIN dbo.yj_dept d ON d.id = u.dept_id
OUTER APPLY (SELECT TOP 1 x.部门编码 FROM dbo.bs_dept x
             WHERE LTRIM(RTRIM(ISNULL(x.部门名称,N''))) = LTRIM(RTRIM(d.dept_name))
               AND ISNULL(x.asp_cancel,'N')<>'Y'
             ORDER BY CASE WHEN ISNULL(x.停用,0)=1 THEN 1 ELSE 0 END, x.id) b
WHERE ISNULL(r.部门编码,N'') = N'';
PRINT N'  按操作人组织架构部门补:' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行';

PRINT '=== 复核(最近 4 张退料单 + 4 张其他出库单) ===';
SELECT TOP 4 单据编号, ISNULL(部门编码,'(空)') AS 退料部门, ISNULL(领用人,'') AS 领用人, ISNULL(经手人编码,'') AS 经手人编码
FROM dbo.bd_material_ret ORDER BY id DESC;
SELECT TOP 4 单据编号, ISNULL(部门,'(空)') AS 部门, ISNULL(经手人,'') AS 经手人, ISNULL(经手人编码,'') AS 经手人编码
FROM dbo.bd_other_out ORDER BY id DESC;
