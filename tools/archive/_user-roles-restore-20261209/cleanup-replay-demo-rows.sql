/* ============================================================================
 * cleanup-replay-demo-rows.sql —— 删除 2026-12-09 13:32 整链重放灌进来的演示数据
 * ----------------------------------------------------------------------------
 * 事故：_bs_part3_data.sql 重放，把 16 张基础设置表的**演示/测试数据**又插了一遍
 *   （该脚本是"基础设置数据迁移"，INSERT 没有 IF NOT EXISTS 守卫，且未包事务 ⇒ 逐条提交）。
 * 判据（精确、可复核）：asp_user1 = 'migration' 且 asp_time1 落在 2026-12-09 13:30~13:45。
 *   原始安装那批同样的数据也是 'migration'，但时间戳是 2026-09-01/09-23 ⇒ 用时间窗区分。
 * ⚠ bs_wh / bs_inv / bs_dept / bs_route 里插的是**既有编码的重复行**（同一编码出现多行），
 *   删除只删重复的那份，档案与单据引用（按编码）不受影响。
 * ========================================================================== */
SET NOCOUNT ON;
-- 这几张表上有筛选索引/索引视图,执行 DELETE 必须 QUOTED_IDENTIFIER ON(sqlcmd 默认 OFF ⇒ 报"SET 选项不正确")
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
DECLARE @lo datetime = '2026-12-09 13:30', @hi datetime = '2026-12-09 13:45';
DECLARE @t sysname, @n int, @total int = 0, @sql nvarchar(max);

DECLARE cur CURSOR LOCAL FAST_FORWARD FOR
  SELECT name FROM (VALUES ('bs_bom'),('bs_dept'),('bs_emp'),('bs_equip'),('bs_inv'),('bs_inv_price'),
    ('bs_op'),('bs_partner'),('bs_proj'),('bs_region'),('bs_reject'),('bs_route'),('bs_team'),
    ('bs_uom'),('bs_wc'),('bs_wh')) v(name);
OPEN cur; FETCH NEXT FROM cur INTO @t;
WHILE @@FETCH_STATUS = 0
BEGIN
  SET @sql = N'DELETE FROM ' + QUOTENAME(@t) + N' WHERE asp_user1 = ''migration'' AND asp_time1 >= @lo AND asp_time1 < @hi';
  BEGIN TRY
    EXEC sp_executesql @sql, N'@lo datetime, @hi datetime', @lo, @hi;
    SET @n = @@ROWCOUNT;
    SET @total = @total + @n;
    PRINT @t + N' 删除 ' + CAST(@n AS nvarchar(10)) + N' 行';
  END TRY
  BEGIN CATCH
    PRINT @t + N' [失败] ' + ERROR_MESSAGE();
  END CATCH
  FETCH NEXT FROM cur INTO @t;
END
CLOSE cur; DEALLOCATE cur;

PRINT N'合计删除 ' + CAST(@total AS nvarchar(10)) + N' 行';

/* ---- 删后自检:重复编码应归零 ---- */
SELECT N'bs_wh 重复编码'   AS 检查项, COUNT(*) AS 剩余 FROM (SELECT 仓库编码 FROM bs_wh GROUP BY 仓库编码 HAVING COUNT(*) > 1) x
UNION ALL SELECT N'bs_inv 重复编码', COUNT(*) FROM (SELECT 存货编码 FROM bs_inv GROUP BY 存货编码 HAVING COUNT(*) > 1) y
UNION ALL SELECT N'bs_dept 重复名称', COUNT(*) FROM (SELECT 部门名称 FROM bs_dept GROUP BY 部门名称 HAVING COUNT(*) > 1) z;
