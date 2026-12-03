/* =============================================================================
   采购链赠品口径 —— 暂收/检验/入库三单增「赠品数量」+ 来料检验单「备注」上单不上纸
   ─────────────────────────────────────────────────────────────────────────────
   用户口径(2026-12-04 三轮对话):
     ① 「生单上加入赠品数量,批次号,仓位不变。有采购订单号,但是采购订单行号为 0,价格也为 0,
         这是和非赠品的区分。销售出库单一样。」
        ⇒ 赠品判定 = 有采购订单号 + 采购订单行号 0 + 单价 0(与销售侧 shipNote.isGiftLine 同源);
          生单界面「一行两数量」(本次数量 + 赠品数量),批次号/仓位共用 → 暂收单拆两行(正常行带价、
          赠品行 0 价 0 金额)、来料检验单合并一行(数量=合计、赠品数量=其中赠品)、采购入库再拆两行。
     ② 「在送料暂收正常显示,在来料检验单合并显示,到采购入库再区分开来」⇒ 三站都要能记住"其中的赠品"。
     ③ 「赠品不算价格,只加入数量就行」⇒ 赠品行 数量进入账,单价/金额恒 0。
     ④ 「合格数量与不合格数量总和不等于送料数量,在提交审核的时候要弹窗提示…审核也是一样」;
        「要备注在单据上,不上纸」⇒ 来料检验单表头「备注」解隐藏(单据上可见),
        来料检验单**没有打印模板**(yj_report_template 只有 SO_ORDER / QC_OQC_REPORT / QC_PROC_INSP),
        故天然不上纸。
   ─────────────────────────────────────────────────────────────────────────────
   为什么必须先有这一列:`sl_recv_detail` / `qc_insp_detail` 连「是否赠品」都没有(全库带该列的只有
     bl_pu_order / bl_purchase_in / bl_sale_in / bl_sale_out / bl_so_order),赠品一拆两行就无处落账。
   为什么用「赠品数量」而不是布尔:合并后的检验行要记住"合计里多少是赠品",入库拆分靠它还原;
     布尔只能说明整行是不是赠品,拆不出来。
   幂等:物理列 COL_LENGTH 守;字段行 NOT EXISTS 守;备注解隐藏用窄条件 + 行数守卫;
        重跑 0 行变化。末尾三态自检(不存在=提示 / 存在但没达到=RAISERROR / 成功=PASS)。
   执行:正式 HSDZ_MES + 测试 HSDZ_MES_TEST 两账套都要跑(工具 tools/DbSync.java)。
   ============================================================================= */
SET NOCOUNT ON;
GO

/* ── 1. 物理列 [赠品数量] decimal(18,4)(三张行表;与 数量/实收数量 同为 decimal(18,4)) ── */
DECLARE @t sysname, @sql nvarchar(400);
DECLARE tabs CURSOR LOCAL FAST_FORWARD FOR
    SELECT * FROM (VALUES (N'sl_recv_detail'), (N'qc_insp_detail'), (N'bl_purchase_in')) AS v(t);
OPEN tabs;
FETCH NEXT FROM tabs INTO @t;
WHILE @@FETCH_STATUS = 0
BEGIN
    IF OBJECT_ID(N'dbo.' + @t) IS NULL
        PRINT N'[SKIP] dbo.' + @t + N' 不存在(非本系统账套?)';
    ELSE IF COL_LENGTH(N'dbo.' + @t, N'赠品数量') IS NULL
    BEGIN
        SET @sql = N'ALTER TABLE dbo.' + @t + N' ADD [赠品数量] decimal(18,4) NULL';
        EXEC sp_executesql @sql;
        PRINT N'[ADD] ' + @t + N'.赠品数量 decimal(18,4) NULL';
    END
    ELSE
        PRINT N'[SKIP] ' + @t + N'.赠品数量 已存在';
    FETCH NEXT FROM tabs INTO @t;
END
CLOSE tabs;
DEALLOCATE tabs;
GO

/* ── 2. 列中文注明(数据库规范 §2.2:新列必须写 MS_Description;class=1 防索引 id 撞列 id) ── */
DECLARE @t2 sysname, @sql2 nvarchar(700), @desc nvarchar(300);
DECLARE tabs2 CURSOR LOCAL FAST_FORWARD FOR
    SELECT * FROM (VALUES (N'sl_recv_detail'), (N'qc_insp_detail'), (N'bl_purchase_in')) AS v(t);
OPEN tabs2;
FETCH NEXT FROM tabs2 INTO @t2;
WHILE @@FETCH_STATUS = 0
BEGIN
    IF COL_LENGTH(N'dbo.' + @t2, N'赠品数量') IS NOT NULL
    BEGIN
        SET @desc = N'赠品数量:该行数量里属于赠品的份额(赠品不计价,单价与金额恒为 0)。判定口径 = 有采购订单号 + 采购订单行号 0 + 单价 0,与销售出库同一口径。'
        -- 表名/列名走参数,只有属性名是字面量(照 migrate-stock-flow-trace-cols 的写法)
        IF EXISTS (SELECT 1 FROM sys.extended_properties ep
                   WHERE ep.class = 1 AND ep.major_id = OBJECT_ID(N'dbo.' + @t2)
                     AND ep.minor_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.' + @t2), N'赠品数量', 'ColumnId')
                     AND ep.name = N'MS_Description')
            SET @sql2 = N'EXEC sp_updateextendedproperty N''MS_Description'', @v, N''SCHEMA'', N''dbo'', N''TABLE'', @t, N''COLUMN'', N''赠品数量''';
        ELSE
            SET @sql2 = N'EXEC sp_addextendedproperty N''MS_Description'', @v, N''SCHEMA'', N''dbo'', N''TABLE'', @t, N''COLUMN'', N''赠品数量''';
        EXEC sp_executesql @sql2, N'@v nvarchar(300), @t sysname', @v = @desc, @t = @t2;
        PRINT N'[OK] ' + @t2 + N'.赠品数量 列注明已写';
    END
    FETCH NEXT FROM tabs2 INTO @t2;
END
CLOSE tabs2;
DEALLOCATE tabs2;
GO

/* ── 3. yj_field 登记(三单明细;seq 取各自空档:暂收 100→120 之间=110 /
      检验 80→90 之间=85 / 入库 40→60 之间=50。都避开既有 seq,不撞号) ── */
IF COL_LENGTH(N'dbo.sl_recv_detail', N'赠品数量') IS NULL
    PRINT N'[SKIP] 物理列不存在,跳过 yj_field 登记';
ELSE
BEGIN
    IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = 'QC_RECV' AND col_name = N'赠品数量')
    BEGIN
        INSERT INTO yj_field (panel_code, col_name, label, data_type, dict_sql, ref_panel, ref_field,
                              display_field, place, seq, width, editable, required, hidden, visible)
        VALUES ('QC_RECV', N'赠品数量', N'赠品数量', N'小数', NULL, NULL, NULL, NULL, N'detail', 110, 100, 1, 0, 0, 1);
        PRINT N'[ADD] yj_field QC_RECV.赠品数量';
    END
    ELSE PRINT N'[SKIP] yj_field QC_RECV.赠品数量 已登记';

    IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = 'QC_INSP' AND col_name = N'赠品数量')
    BEGIN
        INSERT INTO yj_field (panel_code, col_name, label, data_type, dict_sql, ref_panel, ref_field,
                              display_field, place, seq, width, editable, required, hidden, visible)
        VALUES ('QC_INSP', N'赠品数量', N'赠品数量', N'小数', NULL, NULL, NULL, NULL, N'detail', 85, 100, 1, 0, 0, 1);
        PRINT N'[ADD] yj_field QC_INSP.赠品数量';
    END
    ELSE PRINT N'[SKIP] yj_field QC_INSP.赠品数量 已登记';

    IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = 'PURCHASE_IN' AND col_name = N'赠品数量')
    BEGIN
        INSERT INTO yj_field (panel_code, col_name, label, data_type, dict_sql, ref_panel, ref_field,
                              display_field, place, seq, width, editable, required, hidden, visible)
        VALUES ('PURCHASE_IN', N'赠品数量', N'赠品数量', N'小数', NULL, NULL, NULL, NULL, N'detail', 50, 100, 1, 0, 0, 1);
        PRINT N'[ADD] yj_field PURCHASE_IN.赠品数量';
    END
    ELSE PRINT N'[SKIP] yj_field PURCHASE_IN.赠品数量 已登记';
END
GO

/* ── 4. 来料检验单表头「备注」解隐藏(用户口径「要备注在单据上,不上纸」) ──────────
   现状实测:QC_INSP.备注 place='header,detail' / visible=0 / hidden=1 / editable=1。
   处理:① place 收成 'header' —— 它是**单据级**备注(数量差异确认留痕),不该再占明细表格一列;
        ② visible=1 / hidden=0 —— 单据上看得见。
   为什么不上纸:本单没有打印模板(yj_report_template 只有 SO_ORDER/QC_OQC_REPORT/QC_PROC_INSP),
        也没有 print-formats 入口 ⇒ 解隐藏只影响屏幕。 */
IF EXISTS (SELECT 1 FROM yj_field WHERE panel_code = 'QC_INSP' AND label = N'备注')
BEGIN
    UPDATE yj_field
       SET place = N'header', visible = 1, hidden = 0
     WHERE panel_code = 'QC_INSP' AND label = N'备注';
    PRINT N'[UPD] QC_INSP.备注 → place=header / visible=1 / hidden=0(命中 '
        + CAST(@@ROWCOUNT AS nvarchar(4)) + N' 行)';
END
ELSE PRINT N'[SKIP] QC_INSP 没有「备注」字段行(测试库快照可能不同源)';
GO

/* ── 5. 译名(同一中文标签全局共享;只补缺) ─────────────────────────────────── */
IF NOT EXISTS (SELECT 1 FROM yj_translation WHERE scope = 'field' AND ref_key = N'赠品数量' AND locale = 'en')
    INSERT INTO yj_translation (scope, ref_key, locale, text, source)
    VALUES ('field', N'赠品数量', 'en', N'Gift Qty', 'manual');
GO

/* ── 6. 三态自检 ────────────────────────────────────────────────────────────
   · 三张表的物理列 = 1/1/1
   · 三个面板的字段行 = 1/1/1,且必须 visible=1 且 hidden=0(明细列按 visible 过滤,写 0 = 界面看不见)
   · QC_INSP.备注 必须是 place='header' + visible=1 + hidden=0
*/
DECLARE @c1 int = CASE WHEN COL_LENGTH(N'dbo.sl_recv_detail', N'赠品数量') IS NULL THEN 0 ELSE 1 END,
        @c2 int = CASE WHEN COL_LENGTH(N'dbo.qc_insp_detail', N'赠品数量') IS NULL THEN 0 ELSE 1 END,
        @c3 int = CASE WHEN COL_LENGTH(N'dbo.bl_purchase_in', N'赠品数量') IS NULL THEN 0 ELSE 1 END,
        @f1 int, @f2 int, @f3 int, @fv int, @rm int, @rmv int;

SELECT @f1 = COUNT(*) FROM yj_field WHERE panel_code = 'QC_RECV' AND label = N'赠品数量' AND visible = 1 AND hidden = 0;
SELECT @f2 = COUNT(*) FROM yj_field WHERE panel_code = 'QC_INSP' AND label = N'赠品数量' AND visible = 1 AND hidden = 0;
SELECT @f3 = COUNT(*) FROM yj_field WHERE panel_code = 'PURCHASE_IN' AND label = N'赠品数量' AND visible = 1 AND hidden = 0;
SELECT @fv = COUNT(*) FROM yj_field WHERE label = N'赠品数量' AND place = N'detail';
SELECT @rm = COUNT(*) FROM yj_field WHERE panel_code = 'QC_INSP' AND label = N'备注';
SELECT @rmv = COUNT(*) FROM yj_field WHERE panel_code = 'QC_INSP' AND label = N'备注'
                                     AND place = N'header' AND visible = 1 AND hidden = 0;

PRINT N'[自检] 物理列=' + CAST(@c1 AS nvarchar(2)) + N'/' + CAST(@c2 AS nvarchar(2)) + N'/' + CAST(@c3 AS nvarchar(2))
    + N' / 字段行=' + CAST(@f1 AS nvarchar(2)) + N'/' + CAST(@f2 AS nvarchar(2)) + N'/' + CAST(@f3 AS nvarchar(2))
    + N' / detail 位=' + CAST(@fv AS nvarchar(2))
    + N' / QC_INSP.备注=' + CAST(@rmv AS nvarchar(2)) + N'/' + CAST(@rm AS nvarchar(2));

IF @c1 = 0 AND @c2 = 0 AND @c3 = 0
    PRINT N'[自检-提示] 三张行表都不存在(非本系统账套,跳过即可)';
ELSE IF @c1 <> 1 OR @c2 <> 1 OR @c3 <> 1 OR @f1 <> 1 OR @f2 <> 1 OR @f3 <> 1 OR @fv <> 3
     OR @rm <> 1 OR @rmv <> 1
BEGIN
    RAISERROR(N'[自检-FAIL] 赠品数量 物理列或字段行不足 / visible-hidden 不对 / QC_INSP.备注 未解隐藏 —— 本脚本未达预期,请逐段核对', 16, 1);
END
ELSE
    PRINT N'[自检-PASS] 赠品数量 已落三单(暂收·检验·入库);来料检验单 备注 已在表头可见';
GO
