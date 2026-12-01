/* ============================================================
   单据「人」与「部门」口径对齐(2026-12-01,只跑服务器测试账套 HSDZ_MES_TEST)

   用户口径:
     ①「这个名字要对齐,生产退料和其他退料来的不一样」
        —— 同一列里既有账号(jxg / admin)又有姓名(蒋小刚),要统一成**姓名**;
           「经手人编码」应是员工档案编码(ZY00013),不是账号也不是姓名。
     ②「其他领料和退料的部门都是蒋小刚,应该是默认登陆人部门,并且可选」
        —— 部门列空的,按操作人在**组织架构**(yj_dept)里的部门补上(名称优先;能同名匹配到
           金蝶部门档案 bs_dept 的编码就写编码,转ERP 对得上)。

   幂等:只改「明显是账号/姓名的旧值」与「空的部门」,重复跑第二次改 0 行。
   ============================================================ */
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;

IF DB_NAME() <> N'HSDZ_MES_TEST'
BEGIN
    RAISERROR(N'本脚本只允许在 HSDZ_MES_TEST 执行', 16, 1);
    RETURN;
END

PRINT '=== ① 生产退料单 bd_material_ret ===';
UPDATE r
SET r.领用人 = u.real_name
FROM dbo.bd_material_ret r
JOIN dbo.yj_user u ON u.username = r.领用人
WHERE ISNULL(u.real_name, N'') <> N'' AND r.领用人 <> u.real_name;
PRINT N'  领用人 账号→姓名:' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行';

UPDATE r
SET r.经手人编码 = e.员工编码
FROM dbo.bd_material_ret r
JOIN dbo.bs_emp e ON LTRIM(RTRIM(e.员工名称)) = LTRIM(RTRIM(r.领用人))
WHERE ISNULL(e.员工编码, N'') <> N''
  AND (ISNULL(r.经手人编码, N'') = N'' OR r.经手人编码 = r.领用人);
PRINT N'  经手人编码 补员工编码:' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行';

PRINT '=== ② 其他出库单 bd_other_out ===';
UPDATE o
SET o.经手人 = u.real_name
FROM dbo.bd_other_out o
JOIN dbo.yj_user u ON u.username = o.经手人
WHERE ISNULL(u.real_name, N'') <> N'' AND o.经手人 <> u.real_name;
PRINT N'  经手人 账号→姓名:' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行';

UPDATE o
SET o.经手人编码 = e.员工编码
FROM dbo.bd_other_out o
JOIN dbo.bs_emp e ON LTRIM(RTRIM(e.员工名称)) = LTRIM(RTRIM(o.经手人))
WHERE ISNULL(e.员工编码, N'') <> N''
  AND (ISNULL(o.经手人编码, N'') = N'' OR o.经手人编码 = o.经手人);
PRINT N'  经手人编码 补员工编码:' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行';

PRINT '=== ③ 部门:空的按操作人在组织架构里的部门补(名称/同名编码) ===';
UPDATE o
SET o.部门 = CASE WHEN b.部门编码 IS NULL OR b.部门编码 = N'' THEN d.dept_name ELSE b.部门编码 END
FROM dbo.bd_other_out o
JOIN dbo.yj_user u ON u.username = o.asp_user1 OR u.real_name = o.asp_user1
JOIN dbo.yj_dept d ON d.id = u.dept_id
OUTER APPLY (SELECT TOP 1 x.部门编码 FROM dbo.bs_dept x
             WHERE LTRIM(RTRIM(ISNULL(x.部门名称,N''))) = LTRIM(RTRIM(d.dept_name))
               AND ISNULL(x.asp_cancel,'N') <> 'Y'
             ORDER BY CASE WHEN ISNULL(x.停用,0) = 1 THEN 1 ELSE 0 END, x.id) b
WHERE ISNULL(o.部门, N'') = N'';
PRINT N'  其他出库单 部门:' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行';

PRINT N'  (生产退料的部门由接口按台账回查,不在此批量写)';

PRINT '=== 自检:还有没有「人」列里是账号的 ===';
SELECT N'bd_material_ret.领用人' AS 列, COUNT(*) AS 仍是账号
FROM dbo.bd_material_ret r JOIN dbo.yj_user u ON u.username = r.领用人
UNION ALL
SELECT N'bd_other_out.经手人', COUNT(*)
FROM dbo.bd_other_out o JOIN dbo.yj_user u ON u.username = o.经手人;
