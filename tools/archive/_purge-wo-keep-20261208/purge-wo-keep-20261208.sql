/* ============================================================
   purge-wo-keep-20261208.sql
   只保留「工单日期 = 2026-12-08」的生产工单，其余全部作废（软删）+ 其关联单据一并作废。

   用户口径（2026-12-08）：
     「服务器中除了 12.08 这个日期的生产工单，其他都删除掉。」
     选定范围 = C（全部一起作废：工单行 + 生产台账 + 首件/出货/组装检验 + 产成品入库 +
     生产领料/退料），正式库 HSDZ_MES 与测试库 HSDZ_MES_TEST 都执行。

   为什么用「作废」不物理 DELETE：
     plang 是外部单据表（手机端小程序/参考库直连写），全库口径一直是 asp_cancel='Y' 软删，
     列表/看板/追溯/待排产池都过滤作废行，效果等同删除，但可回滚、不留孤儿。
     留痕标记 = asp_user2 = N'清理12-08以前工单-20261208'（回滚脚本按此标记反查）。
     ⚠ 覆盖 asp_user2（最后修改人）是有意为之：它只记「谁最后动过」，审核人仍在 yj_doc_status.shr。

   用法（tools 目录）：
     ① 直接跑 = DRY-RUN，只打印各表将被作废的行数，不改任何数据；
     ② 核对后把 @apply 改成 1 再跑（幂等：已作废的行不会再被统计/修改）。
   ============================================================ */
SET NOCOUNT ON;

DECLARE @apply bit = 0;                                -- 0 = 只报告 / 1 = 真作废
DECLARE @marker nvarchar(50) = N'清理12-08以前工单-20261208';
DECLARE @keepDate varchar(10) = '2026-12-08';

IF OBJECT_ID(N'dbo.plang', N'U') IS NULL
BEGIN SELECT N'[跳过] 无 plang 表' AS 结果; RETURN; END

IF OBJECT_ID('tempdb..#p') IS NOT NULL DROP TABLE #p;
CREATE TABLE #p (id bigint PRIMARY KEY, pl_no nvarchar(50), xc int);
INSERT INTO #p (id, pl_no, xc)
SELECT p.id, p.pl_no, ISNULL(p.pl_xc, 0)
  FROM dbo.plang p
 WHERE ISNULL(p.asp_cancel, 'N') <> 'Y'
   AND ISNULL(CONVERT(varchar(10), p.pl_date, 23), '') <> @keepDate;

IF OBJECT_ID('tempdb..#keep') IS NOT NULL DROP TABLE #keep;
CREATE TABLE #keep (id bigint PRIMARY KEY, pl_no nvarchar(50), xc int);
INSERT INTO #keep (id, pl_no, xc)
SELECT p.id, p.pl_no, ISNULL(p.pl_xc, 0)
  FROM dbo.plang p
 WHERE ISNULL(p.asp_cancel, 'N') <> 'Y'
   AND CONVERT(varchar(10), p.pl_date, 23) = @keepDate;

IF OBJECT_ID('tempdb..#pc') IS NOT NULL DROP TABLE #pc;
CREATE TABLE #pc (id bigint PRIMARY KEY);
INSERT INTO #pc (id)
SELECT pc.id FROM dbo.plang_pc pc JOIN #p x ON x.id = pc.plang_id;

-- ── 关联单据号（先取号，作废明细/表头时按号定位，避免合单误伤）──
CREATE TABLE #qcf (doc_no nvarchar(60) PRIMARY KEY);
CREATE TABLE #qcp (doc_no nvarchar(60) PRIMARY KEY);
CREATE TABLE #qca (doc_no nvarchar(60) PRIMARY KEY);
CREATE TABLE #fi  (doc_no nvarchar(60) PRIMARY KEY);
CREATE TABLE #mo  (doc_no nvarchar(60) PRIMARY KEY);
CREATE TABLE #mr  (doc_no nvarchar(60) PRIMARY KEY);
INSERT INTO #qcf SELECT h.[单据编号] FROM dbo.qc_first_insp_head h
 WHERE ISNULL(h.asp_cancel,'N')<>'Y' AND EXISTS (SELECT 1 FROM #p x WHERE x.pl_no=h.工单号 AND x.xc=ISNULL(h.[工单行号],0));
INSERT INTO #qcp SELECT h.[单据编号] FROM dbo.qc_proc_insp_head h
 WHERE ISNULL(h.asp_cancel,'N')<>'Y' AND EXISTS (SELECT 1 FROM #p x WHERE x.pl_no=h.工单号 AND x.xc=ISNULL(h.[工单行号],0));
INSERT INTO #qca SELECT h.[单据编号] FROM dbo.qc_asm_insp_head h
 WHERE ISNULL(h.asp_cancel,'N')<>'Y' AND EXISTS (SELECT 1 FROM #p x WHERE x.pl_no=h.工单号 AND x.xc=ISNULL(h.[工单行号],0));
INSERT INTO #fi SELECT f.[单据编号] FROM dbo.bd_finish_in f
 WHERE ISNULL(f.asp_cancel,'N')<>'Y' AND EXISTS (SELECT 1 FROM #p x WHERE x.pl_no=f.加工单号 AND x.xc=ISNULL(f.[工单行号],0));
INSERT INTO #mo SELECT f.[单据编号] FROM dbo.bd_material_out f
 WHERE ISNULL(f.asp_cancel,'N')<>'Y' AND EXISTS (SELECT 1 FROM #p x WHERE x.pl_no=f.加工单号 AND x.xc=ISNULL(f.[工单行号],0));
INSERT INTO #mr SELECT f.[单据编号] FROM dbo.bd_material_ret f
 WHERE ISNULL(f.asp_cancel,'N')<>'Y' AND EXISTS (SELECT 1 FROM #p x WHERE x.pl_no=f.加工单号 AND x.xc=ISNULL(f.[工单行号],0));

-- ── 目标表清单（顺序 = 执行顺序：明细/下游 → 表头 → 工单）──
IF OBJECT_ID('tempdb..#targets') IS NOT NULL DROP TABLE #targets;
CREATE TABLE #targets (seq int PRIMARY KEY, tbl sysname, cond nvarchar(max));
INSERT INTO #targets (seq, tbl, cond) VALUES
 (10, N'scjl',
     N'(t.gd_id IN (SELECT id FROM #pc) OR EXISTS (SELECT 1 FROM #p x WHERE x.pl_no=t.gldh AND x.xc=ISNULL(t.[工单行号],0)))'),
 (11, N'wo_progress',       N't.[工单行id] IN (SELECT id FROM #p)'),
 (12, N'wo_process_line',   N't.[工单行id] IN (SELECT id FROM #p)'),
 (13, N'wo_day_plan',       N't.[工单行id] IN (SELECT id FROM #p)'),
 (14, N'wo_bom',            N't.[工单行id] IN (SELECT id FROM #p)'),
 (15, N'wo_mixing_head',    N't.[工单行id] IN (SELECT id FROM #p)'),
 (16, N'wo_mixing_detail',  N't.[工单行id] IN (SELECT id FROM #p)'),
 (17, N'wo_mixing_list',    N't.[工单行id] IN (SELECT id FROM #p)'),
 (18, N'wo_proc_card_head', N't.[工单行id] IN (SELECT id FROM #p)'),
 (19, N'wo_semi_print',     N'EXISTS (SELECT 1 FROM #p x WHERE x.pl_no=t.工单号 AND x.xc=ISNULL(t.工单行号,0))'),
 (20, N'wo_semi_pick',      N'EXISTS (SELECT 1 FROM #p x WHERE x.pl_no=t.工单号 AND x.xc=ISNULL(t.工单行号,0))'),
 (21, N'wo_pick_doc',       N'EXISTS (SELECT 1 FROM #p x WHERE x.pl_no=t.工单号 AND x.xc=ISNULL(t.工单行号,0))'),
 (22, N'wo_pick_return',    N'EXISTS (SELECT 1 FROM #p x WHERE x.pl_no=t.工单号 AND x.xc=ISNULL(t.工单行号,0))'),
 (30, N'qc_first_insp_detail', N't.[单据编号] IN (SELECT doc_no FROM #qcf)'),
 (31, N'qc_first_insp_head',   N't.[单据编号] IN (SELECT doc_no FROM #qcf)'),
 (32, N'qc_proc_insp_detail',  N't.[单据编号] IN (SELECT doc_no FROM #qcp)'),
 (33, N'qc_proc_insp_head',    N't.[单据编号] IN (SELECT doc_no FROM #qcp)'),
 (34, N'qc_asm_insp_detail',   N't.[单据编号] IN (SELECT doc_no FROM #qca)'),
 (35, N'qc_asm_insp_head',     N't.[单据编号] IN (SELECT doc_no FROM #qca)'),
 (36, N'qc_bhc',      N'EXISTS (SELECT 1 FROM #p x WHERE x.pl_no=t.工单号 AND x.xc=ISNULL(t.[工单行号],0))'),
 (37, N'qc_bhc_detail', N't.[单据编号] IN (SELECT b.[单据编号] FROM dbo.qc_bhc b WHERE ISNULL(b.asp_cancel,''N'')<>''Y'' AND EXISTS (SELECT 1 FROM #p x WHERE x.pl_no=b.工单号 AND x.xc=ISNULL(b.[工单行号],0)))'),
 (38, N'qc_bhc_cp',   N'EXISTS (SELECT 1 FROM #p x WHERE x.pl_no=t.工单号 AND x.xc=ISNULL(t.[工单行号],0))'),
 (39, N'qc_oqc_head', N'EXISTS (SELECT 1 FROM #p x WHERE x.pl_no=t.工单号 AND x.xc=ISNULL(t.[工单行号],0))'),
 (40, N'bl_finish_in',    N't.[单据编号] IN (SELECT doc_no FROM #fi)'),
 (41, N'bd_finish_in',    N't.[单据编号] IN (SELECT doc_no FROM #fi)'),
 (42, N'bl_material_out', N't.[单据编号] IN (SELECT doc_no FROM #mo)'),
 (43, N'bd_material_out', N't.[单据编号] IN (SELECT doc_no FROM #mo)'),
 (44, N'bl_material_ret', N't.[单据编号] IN (SELECT doc_no FROM #mr)'),
 (45, N'bd_material_ret', N't.[单据编号] IN (SELECT doc_no FROM #mr)'),
 (50, N'plang_pc', N't.plang_id IN (SELECT id FROM #p)'),
 (51, N'plang',    N't.id IN (SELECT id FROM #p)');

DECLARE @nP int, @nKeep int, @nPc int, @nQcf int, @nQcp int, @nQca int, @nFi int, @nMo int, @nMr int;
SELECT @nP = COUNT(*) FROM #p;
SELECT @nKeep = COUNT(*) FROM #keep;
SELECT @nPc = COUNT(*) FROM #pc;
SELECT @nQcf = COUNT(*) FROM #qcf;
SELECT @nQcp = COUNT(*) FROM #qcp;
SELECT @nQca = COUNT(*) FROM #qca;
SELECT @nFi = COUNT(*) FROM #fi;
SELECT @nMo = COUNT(*) FROM #mo;
SELECT @nMr = COUNT(*) FROM #mr;

SELECT N'候选工单行' AS 项, @nP AS 行数
UNION ALL SELECT N'保留(2026-12-08)', @nKeep
UNION ALL SELECT N'排产行 plang_pc', @nPc
UNION ALL SELECT N'首件检验单', @nQcf
UNION ALL SELECT N'出货检验(功能)单', @nQcp
UNION ALL SELECT N'出货检验(表观)单', @nQca
UNION ALL SELECT N'产成品入库单', @nFi
UNION ALL SELECT N'生产领料单', @nMo
UNION ALL SELECT N'生产退料单', @nMr;

IF @nP = 0
BEGIN SELECT N'[PASS] 没有需要作废的工单行' AS 结果; RETURN; END

-- ── 逐表统计 / 作废 ──
IF OBJECT_ID('tempdb..#rep') IS NOT NULL DROP TABLE #rep;
CREATE TABLE #rep (seq int, tbl sysname, n int, 结果 nvarchar(400));

DECLARE @nFail int = 0, @nOk int = 0;
DECLARE @seq int, @tbl sysname, @cond nvarchar(max), @sql nvarchar(max), @n int, @msg nvarchar(400);

DECLARE cur CURSOR LOCAL FAST_FORWARD FOR SELECT seq, tbl, cond FROM #targets ORDER BY seq;
OPEN cur;
FETCH NEXT FROM cur INTO @seq, @tbl, @cond;
WHILE @@FETCH_STATUS = 0
BEGIN
    IF OBJECT_ID(N'dbo.' + @tbl, N'U') IS NULL
    BEGIN
        INSERT INTO #rep VALUES (@seq, @tbl, NULL, N'SKIP 表不存在');
        FETCH NEXT FROM cur INTO @seq, @tbl, @cond; CONTINUE;
    END

    BEGIN TRY
        SET @sql = N'SELECT @n = COUNT(*) FROM dbo.' + QUOTENAME(@tbl)
                 + N' t WHERE ISNULL(t.asp_cancel, ''N'') <> ''Y'' AND ' + @cond;
        EXEC sp_executesql @sql, N'@n int OUTPUT', @n = @n OUTPUT;

        IF @apply = 1 AND @n > 0
        BEGIN
            SET @sql = N'UPDATE t SET t.asp_cancel = ''Y'', t.asp_user2 = @mk, t.asp_time2 = GETDATE()'
                     + N' FROM dbo.' + QUOTENAME(@tbl)
                     + N' t WHERE ISNULL(t.asp_cancel, ''N'') <> ''Y'' AND ' + @cond;
            EXEC sp_executesql @sql, N'@mk nvarchar(50)', @mk = @marker;
            SET @nOk = @nOk + @@ROWCOUNT;
            INSERT INTO #rep VALUES (@seq, @tbl, @n, N'作废');
        END
        ELSE
            INSERT INTO #rep VALUES (@seq, @tbl, @n, CASE WHEN @apply = 1 THEN N'无需处理' ELSE N'待作废' END);
    END TRY
    BEGIN CATCH
        SET @msg = ERROR_MESSAGE();
        SET @nFail = @nFail + 1;
        INSERT INTO #rep VALUES (@seq, @tbl, NULL, N'FAIL ' + @msg);
    END CATCH
    FETCH NEXT FROM cur INTO @seq, @tbl, @cond;
END
CLOSE cur; DEALLOCATE cur;

SELECT seq AS 序, tbl AS 表, n AS 行数, 结果 FROM #rep ORDER BY seq;

-- ── 单据状态表 + 占用链（仅正式执行时）──
IF @apply = 1
BEGIN
    DECLARE @st TABLE (panel_code varchar(40), head_table sysname);
    INSERT INTO @st VALUES ('QC_FIRST_INSP', N'qc_first_insp_head'), ('QC_PROC_INSP', N'qc_proc_insp_head'),
        ('QC_ASM_INSP', N'qc_asm_insp_head'), ('QC_BHC', N'qc_bhc'), ('QC_BHC_CP', N'qc_bhc_cp'),
        ('QC_OQC', N'qc_oqc_head'), ('FINISH_IN', N'bd_finish_in'), ('MATERIAL_OUT', N'bd_material_out'),
        ('MATERIAL_RET', N'bd_material_ret');
    DECLARE @pc varchar(40), @ht sysname, @nst int;
    CREATE TABLE #rep2 (seq int, tbl sysname, n int, 结果 nvarchar(400));
    DECLARE c2 CURSOR LOCAL FAST_FORWARD FOR SELECT panel_code, head_table FROM @st;
    OPEN c2; FETCH NEXT FROM c2 INTO @pc, @ht;
    WHILE @@FETCH_STATUS = 0
    BEGIN
        IF OBJECT_ID(N'dbo.' + @ht, N'U') IS NOT NULL
        BEGIN
            BEGIN TRY
                SET @sql = N'UPDATE st SET st.canceled = ''Y'', st.cancel_by = @mk, st.cancel_at = GETDATE(),'
                         + N' st.pending = ''N'', st.update_at = GETDATE()'
                         + N' FROM dbo.yj_doc_status st JOIN dbo.' + QUOTENAME(@ht) + N' h ON h.[单据编号] = st.doc_no'
                         + N' WHERE st.panel_code = @pc AND ISNULL(st.canceled, ''N'') <> ''Y'''
                         + N'   AND ISNULL(h.asp_cancel, ''N'') = ''Y'' AND h.asp_user2 = @mk';
                EXEC sp_executesql @sql, N'@pc varchar(40), @mk nvarchar(50)', @pc = @pc, @mk = @marker;
                SET @nst = @@ROWCOUNT;
                INSERT INTO #rep2 VALUES (90, N'yj_doc_status:' + @pc, @nst, N'状态置作废');
            END TRY
            BEGIN CATCH INSERT INTO #rep2 VALUES (90, N'yj_doc_status:' + @pc, NULL, N'FAIL ' + ERROR_MESSAGE()); END CATCH
        END
        FETCH NEXT FROM c2 INTO @pc, @ht;
    END
    CLOSE c2; DEALLOCATE c2;

    BEGIN TRY
        SET @sql = N'UPDATE l SET l.link_status = ''CANCELLED'''
                 + N' FROM dbo.form_flow_link l WHERE l.link_status = ''ACTIVE'''
                 + N'   AND l.target_panel_code = ''PLANG'' AND l.target_form_no IN (SELECT pl_no FROM #p)';
        EXEC sp_executesql @sql;
        INSERT INTO #rep2 VALUES (99, N'form_flow_link', @@ROWCOUNT, N'撤销 SO→PLANG 占用链');
    END TRY
    BEGIN CATCH INSERT INTO #rep2 VALUES (99, N'form_flow_link', NULL, N'FAIL ' + ERROR_MESSAGE()); END CATCH

    SELECT seq AS 序, tbl AS 表, n AS 行数, 结果 FROM #rep2 ORDER BY seq;
END

IF @apply = 0
BEGIN SELECT N'[DRY-RUN] @apply=0，未修改任何数据；核对后把 @apply 改成 1 再跑。' AS 结果; RETURN; END

SELECT N'[已执行] 合计作废 ' + CAST(@nOk AS nvarchar(10)) + N' 行；失败表 ' + CAST(@nFail AS nvarchar(10)) + N' 个。' AS 结果;

-- ── 自检 ──
DECLARE @liveTotal int, @liveLeft int;
SELECT @liveTotal = COUNT(*) FROM dbo.plang WHERE ISNULL(asp_cancel,'N')<>'Y';
SELECT @liveLeft = COUNT(*) FROM dbo.plang p
 WHERE ISNULL(p.asp_cancel,'N')<>'Y' AND ISNULL(CONVERT(varchar(10), p.pl_date, 23), '') <> @keepDate;
SELECT CASE WHEN @liveLeft = 0 THEN N'[PASS] 已无 2026-12-08 以前的工单行' ELSE N'[FAIL] 仍有 ' + CAST(@liveLeft AS nvarchar(10)) + N' 行未作废' END AS 自检,
       @liveTotal AS 在册工单行数;

SELECT p.pl_no AS 工单号, p.pl_xc AS 行号, CONVERT(varchar(16), p.pl_date, 120) AS 工单日期, p.mc AS 产品
  FROM dbo.plang p WHERE ISNULL(p.asp_cancel,'N')<>'Y' ORDER BY p.pl_date DESC, p.id DESC, p.pl_xc;
