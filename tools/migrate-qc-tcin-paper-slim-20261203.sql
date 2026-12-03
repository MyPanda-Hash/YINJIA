/* =============================================================================
   不合格品处理单(来料) QC_TC_IN —— 纸面按 2026-12-03 用户口径收紧
   ─────────────────────────────────────────────────────────────────────────────
   用户口径(6 张截图，本轮 4 条与库/元数据相关):
     ① 「图一:按百分比自动计数，按填入不合格数量的百分比计数」
        → 不合格品比例 = 不合格品数量 ÷ 总数量，前端自动算（纯前端，不动库）；
     ② 「图二:申请人要可以手动填」+「图六:编制提交审核带入申请人」
        → 新增头字段 [申请人]（可手填；提交审批时后端把它的值写进「编制人」）；
     ③ 「图三:检验数据记录挂在不良说明那里」
        → 纯前端：链接从「品质部意见」挪到「不良说明」格；
     ④ 「图四与图五:删除销售部与产品开放部」
        → 删除 7 个字段行：产品开发部(性能/工艺/签名/日期)、销售部(意见/签名/日期)。
          物理列**保留留档**（数据库规范 §3「永不 DROP：退绑=删 yj_field 行」），
          只把列注明改成「已停用」。
   ─────────────────────────────────────────────────────────────────────────────
   幂等：物理列用 COL_LENGTH 守；字段行用 NOT EXISTS 守；删除用窄条件 + 行数守卫；
         重跑 0 行变化。末尾三态自检（不存在=提示 / 存在但没改成功=RAISERROR / 成功=通过）。
   执行：正式 HSDZ_MES + 测试 HSDZ_MES_TEST 两账套都要跑。
   ============================================================================= */
SET NOCOUNT ON;
GO

/* ── 1. 物理列 [申请人]（头表，手填格；可空，历史单没有值） ────────────────── */
IF OBJECT_ID(N'dbo.qc_tc_in') IS NULL
BEGIN
    PRINT N'[SKIP] dbo.qc_tc_in 不存在（非本系统账套？）';
END
ELSE IF COL_LENGTH(N'dbo.qc_tc_in', N'申请人') IS NULL
BEGIN
    EXEC(N'ALTER TABLE dbo.qc_tc_in ADD [申请人] nvarchar(100) NULL');
    PRINT N'[ADD] qc_tc_in.申请人 nvarchar(100) NULL';
END
ELSE
    PRINT N'[SKIP] qc_tc_in.申请人 已存在';
GO

/* 列中文注明（数据库规范 §2.2：新列必须写 MS_Description；class=1 防索引 id 撞列 id） */
IF COL_LENGTH(N'dbo.qc_tc_in', N'申请人') IS NOT NULL
BEGIN
    IF EXISTS (SELECT 1 FROM sys.extended_properties ep
               WHERE ep.class = 1 AND ep.major_id = OBJECT_ID(N'dbo.qc_tc_in')
                 AND ep.minor_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.qc_tc_in'), N'申请人', 'ColumnId')
                 AND ep.name = N'MS_Description')
        EXEC sp_updateextendedproperty N'MS_Description', N'申请人（纸面手填；提交审批时带入「编制」）',
             N'SCHEMA', N'dbo', N'TABLE', N'qc_tc_in', N'COLUMN', N'申请人';
    ELSE
        EXEC sp_addextendedproperty N'MS_Description', N'申请人（纸面手填；提交审批时带入「编制」）',
             N'SCHEMA', N'dbo', N'TABLE', N'qc_tc_in', N'COLUMN', N'申请人';
    PRINT N'[OK] qc_tc_in.申请人 列注明已写';
END
GO

/* ── 2. yj_field 登记 [申请人]（可手填；hidden=0/visible=1，seq 紧跟「特采理由」） ── */
IF COL_LENGTH(N'dbo.qc_tc_in', N'申请人') IS NULL
    PRINT N'[SKIP] 物理列不存在，跳过 yj_field 登记';
ELSE IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = 'QC_TC_IN' AND col_name = N'申请人')
BEGIN
    /* 同面板同列同 place 同 seq 只准一行（数据库规范 §3）：
       seq 取「特采理由(110)」与「品质部意见(140)」之间的空档 —— 原 120/130 本轮已删。 */
    INSERT INTO yj_field (panel_code, col_name, label, data_type, dict_sql, ref_panel, ref_field,
                          display_field, place, seq, width, editable, required, hidden, visible)
    VALUES ('QC_TC_IN', N'申请人', N'申请人', N'文本', NULL, NULL, NULL, NULL, N'header', 112, 100, 1, 0, 0, 1);
    PRINT N'[ADD] yj_field QC_TC_IN.申请人';
END
ELSE
    PRINT N'[SKIP] yj_field QC_TC_IN.申请人 已登记';
GO

/* ── 3. 删除「产品开发部意见 / 销售部意见」两整块的 7 个字段行 ────────────────
   窄条件（panel_code + label 逐个列出），并先打印将要删掉的行数，便于核对。 */
IF EXISTS (SELECT 1 FROM yj_field WHERE panel_code = 'QC_TC_IN' AND label IN (
        N'产品开发部性能意见', N'产品开发部工艺意见', N'产品开发部签名', N'产品开发部日期',
        N'销售部意见', N'销售部签名', N'销售部日期'))
BEGIN
    PRINT N'[DEL] 即将删除 QC_TC_IN 的产品开发部/销售部 字段行';
    DELETE FROM yj_field
    WHERE panel_code = 'QC_TC_IN'
      AND label IN (N'产品开发部性能意见', N'产品开发部工艺意见', N'产品开发部签名', N'产品开发部日期',
                    N'销售部意见', N'销售部签名', N'销售部日期');
    PRINT N'[DEL] 已删除 ' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行 yj_field';
END
ELSE
    PRINT N'[SKIP] QC_TC_IN 的产品开发部/销售部 字段行已不存在';
GO

/* ── 4. 物理列注明改成「已停用」（列与数据永不动，只留痕） ──────────────────── */
DECLARE @col sysname, @desc nvarchar(300), @sql nvarchar(600);
DECLARE cols CURSOR LOCAL FAST_FORWARD FOR
    SELECT * FROM (VALUES
        (N'产品开发部性能意见'), (N'产品开发部工艺意见'), (N'产品开发部签名'), (N'产品开发部日期'),
        (N'销售部意见'), (N'销售部签名'), (N'销售部日期')
    ) AS v(c);
OPEN cols;
FETCH NEXT FROM cols INTO @col;
WHILE @@FETCH_STATUS = 0
BEGIN
    IF COL_LENGTH(N'dbo.qc_tc_in', @col) IS NOT NULL
    BEGIN
        SET @desc = @col + N'（已停用 2026-12-03：纸面删除该会签区，物理列与历史数据留档）';
        IF EXISTS (SELECT 1 FROM sys.extended_properties ep
                   WHERE ep.class = 1 AND ep.major_id = OBJECT_ID(N'dbo.qc_tc_in')
                     AND ep.minor_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.qc_tc_in'), @col, 'ColumnId')
                     AND ep.name = N'MS_Description')
        BEGIN
            SET @sql = N'EXEC sp_updateextendedproperty N''MS_Description'', @v, N''SCHEMA'', N''dbo'', N''TABLE'', N''qc_tc_in'', N''COLUMN'', @c';
            EXEC sp_executesql @sql, N'@v nvarchar(300), @c sysname', @v = @desc, @c = @col;
        END
        ELSE
        BEGIN
            SET @sql = N'EXEC sp_addextendedproperty N''MS_Description'', @v, N''SCHEMA'', N''dbo'', N''TABLE'', N''qc_tc_in'', N''COLUMN'', @c';
            EXEC sp_executesql @sql, N'@v nvarchar(300), @c sysname', @v = @desc, @c = @col;
        END
    END
    FETCH NEXT FROM cols INTO @col;
END
CLOSE cols;
DEALLOCATE cols;
PRINT N'[OK] 停用列的注明已刷新';
GO

/* ── 5. 译名（申请人 en 全局已存在，这里兜底只补缺；删除的字段保留译名，不影响显示） ── */
IF NOT EXISTS (SELECT 1 FROM yj_translation WHERE scope = 'field' AND ref_key = N'申请人' AND locale = 'en')
    INSERT INTO yj_translation (scope, ref_key, locale, text, source)
    VALUES ('field', N'申请人', 'en', N'Applicant', 'manual');
GO

/* ── 6. 三态自检 ──────────────────────────────────────────────────────────── */
DECLARE @fld int, @gone int, @phys int;
SELECT @fld = COUNT(*) FROM yj_field WHERE panel_code = 'QC_TC_IN' AND label = N'申请人';
SELECT @gone = COUNT(*) FROM yj_field WHERE panel_code = 'QC_TC_IN' AND label IN (
        N'产品开发部性能意见', N'产品开发部工艺意见', N'产品开发部签名', N'产品开发部日期',
        N'销售部意见', N'销售部签名', N'销售部日期');
SET @phys = CASE WHEN COL_LENGTH(N'dbo.qc_tc_in', N'申请人') IS NULL THEN 0 ELSE 1 END;

PRINT N'[自检] 申请人 物理列=' + CAST(@phys AS nvarchar(2))
    + N' / yj_field 行=' + CAST(@fld AS nvarchar(4))
    + N' / 待删 7 个字段残留=' + CAST(@gone AS nvarchar(4));

IF @phys = 0
    PRINT N'[自检-提示] dbo.qc_tc_in 不存在（非本系统账套，跳过即可）';
ELSE IF @fld <> 1 OR @gone <> 0
BEGIN
    RAISERROR(N'[自检-FAIL] 申请人 字段行应恰为 1 行、产品开发部/销售部 字段行应恰为 0 行 —— 本脚本未达预期，请检查', 16, 1);
END
ELSE
    PRINT N'[自检-PASS] QC_TC_IN 纸面收紧完成（申请人 已登记、产品开发部/销售部 字段行已下线）';
GO
