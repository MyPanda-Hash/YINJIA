/* migrate-qc-bh-free-opinion-20261204.sql(2026-12-04)
 *
 * 用户口径(不合格品处理单 · 制程 QC_BHC / 成品 QC_BHCP,截图红框指「四．不合格品处理意见」):
 *   「这里是需要能增加一个可任意填写的意见的项」
 *   → 在四个勾选项 + 勾选说明之外,**再加一格与勾选无关、任何时候都能填的「其他意见」**:
 *      编辑态 = 「其他意见：」+ 文本域;只读态/打印 = 标题 + 文字(没填就只印标题,纸面留空线)。
 *
 * 与 2026-12-02 那格「处理意见说明」的分工(别混用):
 *   · 处理意见说明 = **跟着勾选项走的补充**(提交审批后只印已勾选项 + 这段文字);
 *   · 其他意见     = **独立意见**(勾不勾、勾哪一条都能写,比如「经挑选后由 XX 使用」「下批加强来料检验」)。
 *
 * 本脚本只做「库」这一侧:补物理列 + 登记 yj_field + 译名 + 中文注明 + 自检。
 * 纸面/渲染在 frontend/src/core/views/docSheetConfigs.js(QC_BHC 四．处理意见节的 freeNote)
 * 与 DocSheet.vue(.q-free-note);QC_BHCP 展开继承 QC_BHC 的 rows,不用各改一遍。
 *
 * 口径:
 *   · 新列一律中文列名(ADR-0001 数据键不翻译);
 *   · 「其他意见」是纸面填写区 ⇒ hidden=0、editable=1、place='header'(与同节的「处理意见说明」一致,
 *     只有 hidden=1 的落款类字段才不参与通用表单);
 *   · 幂等:加列 IF COL_LENGTH IS NULL、字段/译名 INSERT NOT EXISTS;两账套均执行。
 */
SET NOCOUNT ON;
GO
IF DB_NAME() = N'master' USE HSDZ_MES;
GO
PRINT N'== migrate-qc-bh-free-opinion-20261204 ==';
GO

/* ═════════ A. 物理列(两张处理单单头) ═════════ */
IF COL_LENGTH(N'dbo.qc_bhc', N'其他意见') IS NULL
BEGIN ALTER TABLE dbo.qc_bhc ADD [其他意见] nvarchar(1000) NULL; PRINT N'[OK] qc_bhc.[其他意见]'; END
ELSE PRINT N'[SKIP] qc_bhc.[其他意见]';
GO
IF COL_LENGTH(N'dbo.qc_bhc_cp', N'其他意见') IS NULL
BEGIN ALTER TABLE dbo.qc_bhc_cp ADD [其他意见] nvarchar(1000) NULL; PRINT N'[OK] qc_bhc_cp.[其他意见]'; END
ELSE PRINT N'[SKIP] qc_bhc_cp.[其他意见]';
GO

/* ═════════ B. 列中文注明(表/列存在才写;两账套 schema 不同步时三态自检兜底) ═════════ */
DECLARE @t sysname, @col sysname, @desc nvarchar(500), @obj int;
DECLARE cur CURSOR LOCAL FAST_FORWARD FOR
    SELECT * FROM (VALUES
        (N'qc_bhc',    N'其他意见',
         N'其他意见:四．不合格品处理意见章节里与四个勾选项无关的自由意见格,任何时候都能填、只读态与打印都印出来(2026-12-04 用户口径)'),
        (N'qc_bhc_cp', N'其他意见',
         N'其他意见:四．不合格品处理意见章节里与四个勾选项无关的自由意见格,任何时候都能填、只读态与打印都印出来(2026-12-04 用户口径)')
    ) AS v(tbl, col, [desc]);
OPEN cur;
FETCH NEXT FROM cur INTO @t, @col, @desc;
WHILE @@FETCH_STATUS = 0
BEGIN
    SET @obj = OBJECT_ID(N'dbo.' + @t);
    IF @obj IS NOT NULL AND COL_LENGTH(N'dbo.' + @t, @col) IS NOT NULL
    BEGIN
        IF NOT EXISTS (SELECT 1 FROM sys.extended_properties
                       WHERE major_id = @obj
                         AND minor_id = COLUMNPROPERTY(@obj, @col, 'ColumnId')
                         AND name = N'MS_Description')
            EXEC sp_addextendedproperty N'MS_Description', @desc,
                N'SCHEMA', N'dbo', N'TABLE', @t, N'COLUMN', @col;
        ELSE
            EXEC sp_updateextendedproperty N'MS_Description', @desc,
                N'SCHEMA', N'dbo', N'TABLE', @t, N'COLUMN', @col;
    END
    FETCH NEXT FROM cur INTO @t, @col, @desc;
END
CLOSE cur;
DEALLOCATE cur;
GO

/* ═════════ C. yj_field 登记(纸面「四．不合格品处理意见」的自由意见格) ═════════
   紧跟在「处理意见说明」(seq 151)之后 ⇒ seq 152。 */
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_BHC' AND col_name = N'其他意见')
    INSERT INTO yj_field (panel_code, col_name, label, data_type, place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_BHC', N'其他意见', N'其他意见', N'文本', N'header', 152, 200, 1, 0, 0, 1);
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_BHCP' AND col_name = N'其他意见')
    INSERT INTO yj_field (panel_code, col_name, label, data_type, place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_BHCP', N'其他意见', N'其他意见', N'文本', N'header', 152, 200, 1, 0, 0, 1);
GO

/* ═════════ D. 字段译名(AGENTS §2.1:新增字段至少 en,zh-TW 一并给) ═════════ */
IF NOT EXISTS (SELECT 1 FROM yj_translation WHERE scope = 'field' AND ref_key = N'其他意见' AND locale = 'en')
    INSERT INTO yj_translation (scope, ref_key, locale, text, source)
    VALUES ('field', N'其他意见', 'en', N'Other Comments', 'manual');
IF NOT EXISTS (SELECT 1 FROM yj_translation WHERE scope = 'field' AND ref_key = N'其他意见' AND locale = 'zh-TW')
    INSERT INTO yj_translation (scope, ref_key, locale, text, source)
    VALUES ('field', N'其他意见', 'zh-TW', N'其他意見', 'manual');
GO

/* ═════════ E. 自检(三态:不存在=提示跳过 / 存在但不对=RAISERROR / 成功=PASS) ═════════ */
DECLARE @fail nvarchar(400) = N'';
DECLARE @expect TABLE (tbl sysname, col sysname);
INSERT INTO @expect (tbl, col) VALUES (N'qc_bhc', N'其他意见'), (N'qc_bhc_cp', N'其他意见');

SELECT @fail = @fail + N'缺列[' + e.tbl + N'.' + e.col + N'] '
  FROM @expect e
 WHERE COL_LENGTH(N'dbo.' + e.tbl, e.col) IS NULL;

DECLARE @fieldN int = (SELECT COUNT(*) FROM yj_field
    WHERE panel_code IN (N'QC_BHC', N'QC_BHCP') AND col_name = N'其他意见'
      AND editable = 1 AND hidden = 0 AND place LIKE N'%header%');
IF @fieldN <> 2 SET @fail = @fail + N'yj_field 纸面可填写登记 ' + CAST(@fieldN AS nvarchar(10)) + N' 条(应 2) ';

DECLARE @transN int = (SELECT COUNT(*) FROM yj_translation
    WHERE scope = 'field' AND ref_key = N'其他意见' AND locale IN ('en', 'zh-TW'));
IF @transN <> 2 SET @fail = @fail + N'译名 ' + CAST(@transN AS nvarchar(10)) + N'/2 ';

DECLARE @descN int = (SELECT COUNT(*) FROM sys.extended_properties p
    JOIN sys.tables t ON t.object_id = p.major_id
    JOIN sys.columns c ON c.object_id = t.object_id AND c.column_id = p.minor_id
    WHERE t.name IN (N'qc_bhc', N'qc_bhc_cp') AND c.name = N'其他意见'
      AND p.name = N'MS_Description');
IF @descN <> 2 SET @fail = @fail + N'中文注明 ' + CAST(@descN AS nvarchar(10)) + N'/2 ';

DECLARE @db sysname = DB_NAME();
IF @fail = N''
    RAISERROR(N'[PASS] %s 不合格品处理单(制程/成品)「其他意见」自由意见格已就绪(2 列 + 2 字段 + 译名 + 中文注明)', 10, 1, @db);
ELSE
    RAISERROR(N'[FAIL] %s %s', 16, 1, @db, @fail);
GO
