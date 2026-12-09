/* ============================================================
   rollback-wo-keep-20261208.sql
   回滚 purge-wo-keep-20261208.sql：把该次作废的工单/单据全部恢复为未作废。

   原理：purge 把所有被作废的行打了同一个标记 asp_user2 = N'清理12-08以前工单-20261208'
   （单据状态表打在 cancel_by），本脚本只反查该标记，不碰其它作废数据。

   ⚠ 已知边界：
     ① asp_user2（最后修改人）被标记覆盖，回滚后只能清空，不能还原成原来的操作人；
     ② form_flow_link 没有作废时间戳，只能按「target=PLANG 且 link_status=CANCELLED」整片恢复，
        会连带把本次之前就已撤销的 1 条占用链一起激活（2026-12-08 实测仅 1 条）。
   用法：先跑 @apply=0 看行数，确认后改 1 再跑（幂等）。
   ============================================================ */
SET NOCOUNT ON;

DECLARE @apply bit = 0;
DECLARE @marker nvarchar(50) = N'清理12-08以前工单-20261208';

IF OBJECT_ID('tempdb..#t') IS NOT NULL DROP TABLE #t;
CREATE TABLE #t (seq int PRIMARY KEY, tbl sysname);
INSERT INTO #t (seq, tbl) VALUES
 (10, N'scjl'), (11, N'wo_progress'), (12, N'wo_process_line'), (13, N'wo_day_plan'),
 (14, N'wo_bom'), (15, N'wo_mixing_head'), (16, N'wo_mixing_detail'), (17, N'wo_mixing_list'),
 (18, N'wo_proc_card_head'), (19, N'wo_semi_print'), (20, N'wo_semi_pick'), (21, N'wo_pick_doc'),
 (22, N'wo_pick_return'), (30, N'qc_first_insp_detail'), (31, N'qc_first_insp_head'),
 (32, N'qc_proc_insp_detail'), (33, N'qc_proc_insp_head'), (34, N'qc_asm_insp_detail'),
 (35, N'qc_asm_insp_head'), (36, N'qc_bhc'), (37, N'qc_bhc_detail'), (38, N'qc_bhc_cp'),
 (39, N'qc_oqc_head'), (40, N'bl_finish_in'), (41, N'bd_finish_in'), (42, N'bl_material_out'),
 (43, N'bd_material_out'), (44, N'bl_material_ret'), (45, N'bd_material_ret'),
 (50, N'plang_pc'), (51, N'plang');

CREATE TABLE #rep (seq int, tbl sysname, n int, 结果 nvarchar(400));

-- 先抓「被作废的工单号」：下面循环会把 plang.asp_user2 清空，占用链子查询必须靠这份快照
IF OBJECT_ID('tempdb..#plnos') IS NOT NULL DROP TABLE #plnos;
CREATE TABLE #plnos (pl_no nvarchar(50) PRIMARY KEY);
INSERT INTO #plnos (pl_no)
SELECT DISTINCT pl_no FROM dbo.plang WHERE asp_cancel = 'Y' AND asp_user2 = @marker;

DECLARE @seq int, @tbl sysname, @sql nvarchar(max), @n int;
DECLARE cur CURSOR LOCAL FAST_FORWARD FOR SELECT seq, tbl FROM #t ORDER BY seq;
OPEN cur; FETCH NEXT FROM cur INTO @seq, @tbl;
WHILE @@FETCH_STATUS = 0
BEGIN
    IF OBJECT_ID(N'dbo.' + @tbl, N'U') IS NOT NULL
    BEGIN TRY
        SET @sql = N'SELECT @n = COUNT(*) FROM dbo.' + QUOTENAME(@tbl)
                 + N' WHERE asp_cancel = ''Y'' AND asp_user2 = @mk';
        EXEC sp_executesql @sql, N'@mk nvarchar(50), @n int OUTPUT', @mk = @marker, @n = @n OUTPUT;
        IF @apply = 1 AND @n > 0
        BEGIN
            SET @sql = N'UPDATE dbo.' + QUOTENAME(@tbl)
                     + N' SET asp_cancel = ''N'', asp_user2 = NULL, asp_time2 = NULL'
                     + N' WHERE asp_cancel = ''Y'' AND asp_user2 = @mk';
            EXEC sp_executesql @sql, N'@mk nvarchar(50)', @mk = @marker;
            INSERT INTO #rep VALUES (@seq, @tbl, @n, N'已恢复');
        END
        ELSE INSERT INTO #rep VALUES (@seq, @tbl, @n, CASE WHEN @apply = 1 THEN N'无标记行' ELSE N'待恢复' END);
    END TRY
    BEGIN CATCH INSERT INTO #rep VALUES (@seq, @tbl, NULL, N'FAIL ' + ERROR_MESSAGE()); END CATCH
    FETCH NEXT FROM cur INTO @seq, @tbl;
END
CLOSE cur; DEALLOCATE cur;

IF @apply = 1
BEGIN
    BEGIN TRY
        UPDATE dbo.yj_doc_status
           SET canceled = 'N', cancel_by = NULL, cancel_at = NULL, update_at = GETDATE()
         WHERE cancel_by = @marker AND canceled = 'Y';
        INSERT INTO #rep VALUES (90, N'yj_doc_status', @@ROWCOUNT, N'状态恢复');
    END TRY
    BEGIN CATCH INSERT INTO #rep VALUES (90, N'yj_doc_status', NULL, N'FAIL ' + ERROR_MESSAGE()); END CATCH

    BEGIN TRY
        UPDATE l SET l.link_status = 'ACTIVE'
          FROM dbo.form_flow_link l
         WHERE l.link_status = 'CANCELLED' AND l.target_panel_code = 'PLANG'
           AND l.target_form_no IN (SELECT pl_no FROM #plnos);
        INSERT INTO #rep VALUES (99, N'form_flow_link', @@ROWCOUNT, N'占用链恢复');
    END TRY
    BEGIN CATCH INSERT INTO #rep VALUES (99, N'form_flow_link', NULL, N'FAIL ' + ERROR_MESSAGE()); END CATCH
END

SELECT seq AS 序, tbl AS 表, n AS 行数, 结果 FROM #rep ORDER BY seq;
SELECT N'被作废的工单号数' AS 项, COUNT(*) AS 值 FROM #plnos;

IF @apply = 0 SELECT N'[DRY-RUN] @apply=0，未修改任何数据；核对后把 @apply 改成 1 再跑。' AS 结果;
ELSE SELECT N'[已回滚]' AS 结果;
