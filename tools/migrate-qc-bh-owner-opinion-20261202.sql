/* migrate-qc-bh-owner-opinion-20261202.sql(2026-12-02)
 *
 * 用户口径(不合格品处理单 · 制程 QC_BHC / 成品 QC_BHCP,六条需求里的第 1、2、3 条):
 *   ② 责任人:「表头的责任人不要自动带当前用户,自己填写;底部的责任人是当前账号,但可以改」
 *      → 表头业务格「责任人」不再预填/不被提交刷新;
 *        底部落款第一格「责任人」改绑**独立列「落款责任人」**,建单预填当前账号姓名、
 *        可手改、保存落库(后端口径见 ButtonService.QC_DOC_PREPARER / PREPARER_EDITABLE_PANELS);
 *   ③ 不合格品处理意见:「处理意见要能填写;提交审批之后只显示勾选的那一条 + 后面填的文字」
 *      → 新增可填写列「处理意见说明」(与 4 个勾选项同段渲染;只读态只渲染勾选项 + 该文字)。
 *
 * 本脚本只做「库」这一侧:补物理列 + 登记 yj_field + 译名 + 中文注明 + 存量回填。
 * 纸面/渲染在 frontend/src/core/views/docSheetConfigs.js 与 DocSheet.vue;
 * 客户名称带入(需求①,上游出货检验单表头)是纯 Java 改动,不涉及本脚本。
 *
 * 口径:
 *   · 新列一律中文列名(ADR-0001 数据键不翻译);
 *   · 「落款责任人」只作落款用(不占纸面普通格、不进列表列)⇒ hidden=1,但 editable=1
 *     (用户要能在底部落款格上手改);「处理意见说明」是纸面填写区 ⇒ hidden=0、editable=1;
 *   · 存量回填:落款责任人 ← 原共用列「责任人」(IS NULL 才写)。历史单底部落款此前就是显示的
 *     这一列的值,回填后纸面不会凭空变空;表头「责任人」的历史值原样保留(不回填、不清空);
 *   · 幂等:加列 IF COL_LENGTH IS NULL、字段/译名 INSERT NOT EXISTS、回填 IS NULL 才写;两账套均执行。
 */
SET NOCOUNT ON;
GO
IF DB_NAME() = N'master' USE HSDZ_MES;
GO
PRINT N'== migrate-qc-bh-owner-opinion-20261202 ==';
GO

/* ═════════ A. 物理列(两张处理单单头) ═════════ */
IF COL_LENGTH(N'dbo.qc_bhc', N'落款责任人') IS NULL
BEGIN ALTER TABLE dbo.qc_bhc ADD [落款责任人] nvarchar(100) NULL; PRINT N'[OK] qc_bhc.[落款责任人]'; END
ELSE PRINT N'[SKIP] qc_bhc.[落款责任人]';
GO
IF COL_LENGTH(N'dbo.qc_bhc', N'处理意见说明') IS NULL
BEGIN ALTER TABLE dbo.qc_bhc ADD [处理意见说明] nvarchar(1000) NULL; PRINT N'[OK] qc_bhc.[处理意见说明]'; END
ELSE PRINT N'[SKIP] qc_bhc.[处理意见说明]';
GO
IF COL_LENGTH(N'dbo.qc_bhc_cp', N'落款责任人') IS NULL
BEGIN ALTER TABLE dbo.qc_bhc_cp ADD [落款责任人] nvarchar(100) NULL; PRINT N'[OK] qc_bhc_cp.[落款责任人]'; END
ELSE PRINT N'[SKIP] qc_bhc_cp.[落款责任人]';
GO
IF COL_LENGTH(N'dbo.qc_bhc_cp', N'处理意见说明') IS NULL
BEGIN ALTER TABLE dbo.qc_bhc_cp ADD [处理意见说明] nvarchar(1000) NULL; PRINT N'[OK] qc_bhc_cp.[处理意见说明]'; END
ELSE PRINT N'[SKIP] qc_bhc_cp.[处理意见说明]';
GO

/* ═════════ B. 列中文注明(表/列存在才写;两账套 schema 不同步时三态自检兜底) ═════════ */
DECLARE @t sysname, @col sysname, @desc nvarchar(500), @obj int;
DECLARE cur CURSOR LOCAL FAST_FORWARD FOR
    SELECT * FROM (VALUES
        (N'qc_bhc',    N'落款责任人',
         N'落款责任人:纸面底部落款第一格「责任人」,建单预填当前账号姓名、可手改;与表头业务格「责任人」分开(2026-12-02 用户口径)'),
        (N'qc_bhc',    N'处理意见说明',
         N'不合格品处理意见说明:四．处理意见章节勾选项之后填写的补充文字;提交审批后只显示勾选项 + 本格文字(2026-12-02 用户口径)'),
        (N'qc_bhc_cp', N'落款责任人',
         N'落款责任人:纸面底部落款第一格「责任人」,建单预填当前账号姓名、可手改;与表头业务格「责任人」分开(2026-12-02 用户口径)'),
        (N'qc_bhc_cp', N'处理意见说明',
         N'不合格品处理意见说明:四．处理意见章节勾选项之后填写的补充文字;提交审批后只显示勾选项 + 本格文字(2026-12-02 用户口径)')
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

/* ═════════ C. yj_field 登记 ═════════ */
/* C0. 表头「责任人」保持业务值口径:可手填(editable=1)、不隐藏 ⇒ 前端是普通输入框,
       save() 收下用户填的值(后端已不再把它当落款格,见 ButtonService.QC_DOC_PREPARER)。 */
UPDATE yj_field SET editable = 1, hidden = 0
 WHERE panel_code IN (N'QC_BHC', N'QC_BHCP') AND col_name = N'责任人';
PRINT N'[ok] QC_BHC/QC_BHCP.责任人 editable=1 hidden=0';
GO

/* C1. 落款责任人(hidden=1:只由纸面 signCells 渲染,不当普通格/列表列) */
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_BHC' AND col_name = N'落款责任人')
    INSERT INTO yj_field (panel_code, col_name, label, data_type, place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_BHC', N'落款责任人', N'落款责任人', N'文本', N'header', 116, 100, 1, 0, 1, 1);
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_BHCP' AND col_name = N'落款责任人')
    INSERT INTO yj_field (panel_code, col_name, label, data_type, place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_BHCP', N'落款责任人', N'落款责任人', N'文本', N'header', 116, 100, 1, 0, 1, 1);
GO

/* C2. 处理意见说明(纸面「四．不合格品处理意见」章节的填写区,紧跟勾选项) */
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_BHC' AND col_name = N'处理意见说明')
    INSERT INTO yj_field (panel_code, col_name, label, data_type, place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_BHC', N'处理意见说明', N'处理意见说明', N'文本', N'header', 151, 200, 1, 0, 0, 1);
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_BHCP' AND col_name = N'处理意见说明')
    INSERT INTO yj_field (panel_code, col_name, label, data_type, place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_BHCP', N'处理意见说明', N'处理意见说明', N'文本', N'header', 151, 200, 1, 0, 0, 1);
GO

/* ═════════ D. 字段译名(AGENTS §2.1:新增字段至少 en,zh-TW 一并给) ═════════ */
DECLARE @k nvarchar(100), @en nvarchar(200), @tw nvarchar(200);
DECLARE tcur CURSOR LOCAL FAST_FORWARD FOR
    SELECT * FROM (VALUES
        (N'落款责任人',   N'Sign-off Responsible Person', N'落款責任人'),
        (N'处理意见说明', N'Disposition Note',            N'處理意見說明')
    ) AS v(k, en, tw);
OPEN tcur;
FETCH NEXT FROM tcur INTO @k, @en, @tw;
WHILE @@FETCH_STATUS = 0
BEGIN
    IF NOT EXISTS (SELECT 1 FROM yj_translation WHERE scope = 'field' AND ref_key = @k AND locale = 'en')
        INSERT INTO yj_translation (scope, ref_key, locale, text, source)
        VALUES ('field', @k, 'en', @en, 'manual');
    IF NOT EXISTS (SELECT 1 FROM yj_translation WHERE scope = 'field' AND ref_key = @k AND locale = 'zh-TW')
        INSERT INTO yj_translation (scope, ref_key, locale, text, source)
        VALUES ('field', @k, 'zh-TW', @tw, 'manual');
    FETCH NEXT FROM tcur INTO @k, @en, @tw;
END
CLOSE tcur;
DEALLOCATE tcur;
GO

/* ═════════ E. 存量回填:落款责任人 ← 责任人(IS NULL 才写;历史单底部落款不变空) ═════════ */
UPDATE qc_bhc SET [落款责任人] = [责任人]
 WHERE ISNULL(asp_cancel, 'N') <> 'Y'
   AND [落款责任人] IS NULL
   AND ISNULL([责任人], N'') <> N'';
PRINT N'[backfill] qc_bhc.[落款责任人] ← [责任人]';
GO
UPDATE qc_bhc_cp SET [落款责任人] = [责任人]
 WHERE ISNULL(asp_cancel, 'N') <> 'Y'
   AND [落款责任人] IS NULL
   AND ISNULL([责任人], N'') <> N'';
PRINT N'[backfill] qc_bhc_cp.[落款责任人] ← [责任人]';
GO

/* ═════════ F. 自检(三态:不存在=提示跳过 / 存在但不对=RAISERROR / 成功=PASS) ═════════ */
DECLARE @fail nvarchar(400) = N'';
DECLARE @expect TABLE (tbl sysname, col sysname);
INSERT INTO @expect (tbl, col) VALUES
    (N'qc_bhc', N'落款责任人'), (N'qc_bhc', N'处理意见说明'),
    (N'qc_bhc_cp', N'落款责任人'), (N'qc_bhc_cp', N'处理意见说明');

SELECT @fail = @fail + N'缺列[' + e.tbl + N'.' + e.col + N'] '
  FROM @expect e
 WHERE COL_LENGTH(N'dbo.' + e.tbl, e.col) IS NULL;

DECLARE @fieldN int = (SELECT COUNT(*) FROM yj_field
    WHERE panel_code IN (N'QC_BHC', N'QC_BHCP')
      AND col_name IN (N'落款责任人', N'处理意见说明'));
IF @fieldN <> 4 SET @fail = @fail + N'yj_field 新登记 ' + CAST(@fieldN AS nvarchar(10)) + N' 条(应 4) ';

DECLARE @transN int = (SELECT COUNT(DISTINCT ref_key) FROM yj_translation
    WHERE scope = 'field' AND locale = 'en'
      AND ref_key IN (N'落款责任人', N'处理意见说明'));
IF @transN < 2 SET @fail = @fail + N'英文译名 ' + CAST(@transN AS nvarchar(10)) + N'/2 ';

DECLARE @descN int = (SELECT COUNT(*) FROM sys.extended_properties p
    JOIN sys.tables t ON t.object_id = p.major_id
    JOIN sys.columns c ON c.object_id = t.object_id AND c.column_id = p.minor_id
    WHERE t.name IN (N'qc_bhc', N'qc_bhc_cp') AND c.name IN (N'落款责任人', N'处理意见说明')
      AND p.name = N'MS_Description');
IF @descN <> 4 SET @fail = @fail + N'中文注明 ' + CAST(@descN AS nvarchar(10)) + N'/4 ';

DECLARE @respEditable int = (SELECT COUNT(*) FROM yj_field
    WHERE panel_code IN (N'QC_BHC', N'QC_BHCP') AND col_name = N'责任人' AND editable = 1 AND hidden = 0);
IF @respEditable <> 2 SET @fail = @fail + N'表头责任人可编辑 ' + CAST(@respEditable AS nvarchar(10)) + N'/2 ';

DECLARE @db sysname = DB_NAME();
IF @fail = N''
    RAISERROR(N'[PASS] %s 不合格品处理单(制程/成品)落款责任人 + 处理意见说明已就绪(4 列 + 4 字段 + 译名 + 中文注明 + 回填)', 10, 1, @db);
ELSE
    RAISERROR(N'[FAIL] %s %s', 16, 1, @db, @fail);
GO

