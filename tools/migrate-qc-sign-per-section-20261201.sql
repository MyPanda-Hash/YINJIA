/* migrate-qc-sign-per-section-20261201.sql(2026-12-01)
 *
 * 用户口径(五张纸面截图,红框批注):
 *   ① 不合格品处理单(制程)「这个不合格处理单中的不合格报告去除掉」→ 下线「不合格报告单号」格;
 *   ② 不合格品处理单(自制物料)「这些责任人都要可以单独填写」→ 五处落款各绑独立人员列;
 *   ③ 紧急放行通知单「这些内容都要可以勾选。编制要为当前帐号的姓名。责任人要能修改」
 *      → 部门意见勾选落独立结论列 + 编制格改绑独立「编制人」列 + 责任人恢复可改;
 *   ④ 生产异常分析报告「签名需要修改」→ 五处「签名」各绑独立人员列(可手填);
 *   ⑤ 试产材料使用申请单「责任人要可以编写每个独立,编制为当前账号姓名」
 *      → 两处落款各绑独立人员列 + 编制格改绑独立「编制人」列。
 *
 * 本脚本只做「库」这一侧:补物理列 + 登记 yj_field + 译名 + 存量回填 + 下线一格。
 * 纸面/渲染在 frontend/src/core/views/docSheetConfigs.js 与 DocSheet.vue;
 *   「编制格=编制人 / 责任人可改」的后端口径在 ButtonService(QC_DOC_PREPARER / RESP_OWNER_PREFILL)。
 *
 * 口径:
 *   · 新列一律中文列名(ADR-0001 数据键不翻译),place=header、visible=1、hidden=0;
 *   · 人员/签名列 editable=1(纸面可手填、save 收下);「编制人」editable=0(纯落款,建单预填创建人、
 *     提交审批刷成提交人,见 ButtonService.PREPARER_CREATOR_PREFILL);
 *   · 存量回填:分章节列只从原共用列复制一次(IS NULL 才写),已有单据的落款不会凭空消失;
 *     编制人不回填 —— 老单第一次保存/提交时由后端按当前账号写(用户口径「编制=当前帐号姓名」);
 *   · 「不合格报告单号」只删 yj_field 登记行,物理列与历史值保留(同 migrate-qc-drop-lotno-field.sql);
 *   · 幂等:加列 IF COL_LENGTH IS NULL、字段/译名 INSERT NOT EXISTS、回填 IS NULL 才写;两账套均执行。
 */
SET NOCOUNT ON;
GO
IF DB_NAME() = N'master' USE HSDZ_MES;
GO
PRINT N'== migrate-qc-sign-per-section-20261201 ==';
GO

/* ═════════ A. 下线「不合格报告单号」字段行(物理列保留) ═════════ */
DECLARE @dropN int = (SELECT COUNT(*) FROM yj_field
    WHERE panel_code IN (N'QC_BHC', N'QC_BHCP') AND col_name = N'不合格报告单号');
DELETE FROM yj_field WHERE panel_code IN (N'QC_BHC', N'QC_BHCP') AND col_name = N'不合格报告单号';
PRINT N'[drop] 不合格报告单号 字段行删除数 = ' + CAST(@dropN AS nvarchar(10)) + N'(期望首次 2,复跑 0)';
GO

/* ═════════ B. 物理列 ═════════ */

/* B1. 不合格品处理单(自制物料)qc_bhz:五处落款责任人 + 两个部门结论 */
IF COL_LENGTH(N'dbo.qc_bhz', N'问题描述责任人') IS NULL
BEGIN ALTER TABLE dbo.qc_bhz ADD [问题描述责任人] nvarchar(100) NULL; PRINT N'[OK] qc_bhz.[问题描述责任人]'; END
ELSE PRINT N'[SKIP] qc_bhz.[问题描述责任人]';
GO
IF COL_LENGTH(N'dbo.qc_bhz', N'原因分析责任人') IS NULL
BEGIN ALTER TABLE dbo.qc_bhz ADD [原因分析责任人] nvarchar(100) NULL; PRINT N'[OK] qc_bhz.[原因分析责任人]'; END
ELSE PRINT N'[SKIP] qc_bhz.[原因分析责任人]';
GO
IF COL_LENGTH(N'dbo.qc_bhz', N'性能验证责任人') IS NULL
BEGIN ALTER TABLE dbo.qc_bhz ADD [性能验证责任人] nvarchar(100) NULL; PRINT N'[OK] qc_bhz.[性能验证责任人]'; END
ELSE PRINT N'[SKIP] qc_bhz.[性能验证责任人]';
GO
IF COL_LENGTH(N'dbo.qc_bhz', N'处理意见责任人') IS NULL
BEGIN ALTER TABLE dbo.qc_bhz ADD [处理意见责任人] nvarchar(100) NULL; PRINT N'[OK] qc_bhz.[处理意见责任人]'; END
ELSE PRINT N'[SKIP] qc_bhz.[处理意见责任人]';
GO
IF COL_LENGTH(N'dbo.qc_bhz', N'改善效果验证责任人') IS NULL
BEGIN ALTER TABLE dbo.qc_bhz ADD [改善效果验证责任人] nvarchar(100) NULL; PRINT N'[OK] qc_bhz.[改善效果验证责任人]'; END
ELSE PRINT N'[SKIP] qc_bhz.[改善效果验证责任人]';
GO
IF COL_LENGTH(N'dbo.qc_bhz', N'研发部意见结论') IS NULL
BEGIN ALTER TABLE dbo.qc_bhz ADD [研发部意见结论] nvarchar(50) NULL; PRINT N'[OK] qc_bhz.[研发部意见结论]'; END
ELSE PRINT N'[SKIP] qc_bhz.[研发部意见结论]';
GO
IF COL_LENGTH(N'dbo.qc_bhz', N'产品开发部意见结论') IS NULL
BEGIN ALTER TABLE dbo.qc_bhz ADD [产品开发部意见结论] nvarchar(50) NULL; PRINT N'[OK] qc_bhz.[产品开发部意见结论]'; END
ELSE PRINT N'[SKIP] qc_bhz.[产品开发部意见结论]';
GO

/* B2. 不合格品处理单(制程)qc_bhc:三个部门结论(表头「不合格报告单号」列保留) */
IF COL_LENGTH(N'dbo.qc_bhc', N'产品开发部性能意见结论') IS NULL
BEGIN ALTER TABLE dbo.qc_bhc ADD [产品开发部性能意见结论] nvarchar(50) NULL; PRINT N'[OK] qc_bhc.[产品开发部性能意见结论]'; END
ELSE PRINT N'[SKIP] qc_bhc.[产品开发部性能意见结论]';
GO
IF COL_LENGTH(N'dbo.qc_bhc', N'产品开发部工艺意见结论') IS NULL
BEGIN ALTER TABLE dbo.qc_bhc ADD [产品开发部工艺意见结论] nvarchar(50) NULL; PRINT N'[OK] qc_bhc.[产品开发部工艺意见结论]'; END
ELSE PRINT N'[SKIP] qc_bhc.[产品开发部工艺意见结论]';
GO
IF COL_LENGTH(N'dbo.qc_bhc', N'销售部意见结论') IS NULL
BEGIN ALTER TABLE dbo.qc_bhc ADD [销售部意见结论] nvarchar(50) NULL; PRINT N'[OK] qc_bhc.[销售部意见结论]'; END
ELSE PRINT N'[SKIP] qc_bhc.[销售部意见结论]';
GO

/* B3. 紧急放行通知单 qc_jjf:编制人 + 三个部门结论 */
IF COL_LENGTH(N'dbo.qc_jjf', N'编制人') IS NULL
BEGIN ALTER TABLE dbo.qc_jjf ADD [编制人] nvarchar(100) NULL; PRINT N'[OK] qc_jjf.[编制人]'; END
ELSE PRINT N'[SKIP] qc_jjf.[编制人]';
GO
IF COL_LENGTH(N'dbo.qc_jjf', N'产品开发部性能意见结论') IS NULL
BEGIN ALTER TABLE dbo.qc_jjf ADD [产品开发部性能意见结论] nvarchar(50) NULL; PRINT N'[OK] qc_jjf.[产品开发部性能意见结论]'; END
ELSE PRINT N'[SKIP] qc_jjf.[产品开发部性能意见结论]';
GO
IF COL_LENGTH(N'dbo.qc_jjf', N'产品开发部工艺意见结论') IS NULL
BEGIN ALTER TABLE dbo.qc_jjf ADD [产品开发部工艺意见结论] nvarchar(50) NULL; PRINT N'[OK] qc_jjf.[产品开发部工艺意见结论]'; END
ELSE PRINT N'[SKIP] qc_jjf.[产品开发部工艺意见结论]';
GO
IF COL_LENGTH(N'dbo.qc_jjf', N'品质部意见结论') IS NULL
BEGIN ALTER TABLE dbo.qc_jjf ADD [品质部意见结论] nvarchar(50) NULL; PRINT N'[OK] qc_jjf.[品质部意见结论]'; END
ELSE PRINT N'[SKIP] qc_jjf.[品质部意见结论]';
GO

/* B4. 试产材料使用申请单 qc_scp:编制人 + 两处落款责任人 + 三个部门结论 */
IF COL_LENGTH(N'dbo.qc_scp', N'编制人') IS NULL
BEGIN ALTER TABLE dbo.qc_scp ADD [编制人] nvarchar(100) NULL; PRINT N'[OK] qc_scp.[编制人]'; END
ELSE PRINT N'[SKIP] qc_scp.[编制人]';
GO
IF COL_LENGTH(N'dbo.qc_scp', N'材料来源描述责任人') IS NULL
BEGIN ALTER TABLE dbo.qc_scp ADD [材料来源描述责任人] nvarchar(100) NULL; PRINT N'[OK] qc_scp.[材料来源描述责任人]'; END
ELSE PRINT N'[SKIP] qc_scp.[材料来源描述责任人]';
GO
IF COL_LENGTH(N'dbo.qc_scp', N'测试结果责任人') IS NULL
BEGIN ALTER TABLE dbo.qc_scp ADD [测试结果责任人] nvarchar(100) NULL; PRINT N'[OK] qc_scp.[测试结果责任人]'; END
ELSE PRINT N'[SKIP] qc_scp.[测试结果责任人]';
GO
IF COL_LENGTH(N'dbo.qc_scp', N'研发部意见结论') IS NULL
BEGIN ALTER TABLE dbo.qc_scp ADD [研发部意见结论] nvarchar(50) NULL; PRINT N'[OK] qc_scp.[研发部意见结论]'; END
ELSE PRINT N'[SKIP] qc_scp.[研发部意见结论]';
GO
IF COL_LENGTH(N'dbo.qc_scp', N'产品开发部意见结论') IS NULL
BEGIN ALTER TABLE dbo.qc_scp ADD [产品开发部意见结论] nvarchar(50) NULL; PRINT N'[OK] qc_scp.[产品开发部意见结论]'; END
ELSE PRINT N'[SKIP] qc_scp.[产品开发部意见结论]';
GO
IF COL_LENGTH(N'dbo.qc_scp', N'品质部意见结论') IS NULL
BEGIN ALTER TABLE dbo.qc_scp ADD [品质部意见结论] nvarchar(50) NULL; PRINT N'[OK] qc_scp.[品质部意见结论]'; END
ELSE PRINT N'[SKIP] qc_scp.[品质部意见结论]';
GO

/* B5. 生产异常分析报告 qc_scy:五处签名各一列 */
IF COL_LENGTH(N'dbo.qc_scy', N'异常描述签名') IS NULL
BEGIN ALTER TABLE dbo.qc_scy ADD [异常描述签名] nvarchar(100) NULL; PRINT N'[OK] qc_scy.[异常描述签名]'; END
ELSE PRINT N'[SKIP] qc_scy.[异常描述签名]';
GO
IF COL_LENGTH(N'dbo.qc_scy', N'原因分析签名') IS NULL
BEGIN ALTER TABLE dbo.qc_scy ADD [原因分析签名] nvarchar(100) NULL; PRINT N'[OK] qc_scy.[原因分析签名]'; END
ELSE PRINT N'[SKIP] qc_scy.[原因分析签名]';
GO
IF COL_LENGTH(N'dbo.qc_scy', N'改善对策签名') IS NULL
BEGIN ALTER TABLE dbo.qc_scy ADD [改善对策签名] nvarchar(100) NULL; PRINT N'[OK] qc_scy.[改善对策签名]'; END
ELSE PRINT N'[SKIP] qc_scy.[改善对策签名]';
GO
IF COL_LENGTH(N'dbo.qc_scy', N'效果跟踪签名') IS NULL
BEGIN ALTER TABLE dbo.qc_scy ADD [效果跟踪签名] nvarchar(100) NULL; PRINT N'[OK] qc_scy.[效果跟踪签名]'; END
ELSE PRINT N'[SKIP] qc_scy.[效果跟踪签名]';
GO
IF COL_LENGTH(N'dbo.qc_scy', N'品质部意见签名') IS NULL
BEGIN ALTER TABLE dbo.qc_scy ADD [品质部意见签名] nvarchar(100) NULL; PRINT N'[OK] qc_scy.[品质部意见签名]'; END
ELSE PRINT N'[SKIP] qc_scy.[品质部意见签名]';
GO

/* ═════════ C. 列中文注明(中文列名同样补,便于数据字典阅读) ═════════ */
DECLARE @t sysname, @col sysname, @desc nvarchar(500), @obj int;
DECLARE cur CURSOR LOCAL FAST_FORWARD FOR
    SELECT * FROM (VALUES
        (N'qc_bhz', N'问题描述责任人', N'问题描述落款责任人:一．问题描述章节签名，与其它章节分开填(2026-12-01 用户口径)'),
        (N'qc_bhz', N'原因分析责任人', N'原因分析落款责任人:二．原因分析章节签名，与其它章节分开填(2026-12-01 用户口径)'),
        (N'qc_bhz', N'性能验证责任人', N'性能验证落款责任人:三．性能验证章节签名，与其它章节分开填(2026-12-01 用户口径)'),
        (N'qc_bhz', N'处理意见责任人', N'处理意见(品质部)落款责任人:四．不合格品处理意见章节签名(2026-12-01 用户口径)'),
        (N'qc_bhz', N'改善效果验证责任人', N'改善效果验证落款责任人:六．改善效果验证章节签名(2026-12-01 用户口径)'),
        (N'qc_bhz', N'研发部意见结论', N'研发部意见结论:纸面「同意使用/不同意使用」勾选值(2026-12-01 用户口径「这些内容都要可以勾选」)'),
        (N'qc_bhz', N'产品开发部意见结论', N'产品开发部意见结论:纸面「同意使用/不同意使用」勾选值(2026-12-01)'),
        (N'qc_bhc', N'产品开发部性能意见结论', N'产品开发部-性能意见结论:纸面「同意使用/不同意使用」勾选值(2026-12-01)'),
        (N'qc_bhc', N'产品开发部工艺意见结论', N'产品开发部-工艺意见结论:纸面「同意使用/不同意使用」勾选值(2026-12-01)'),
        (N'qc_bhc', N'销售部意见结论', N'销售部意见结论:纸面「同意使用/不同意使用」勾选值(2026-12-01)'),
        (N'qc_jjf', N'编制人', N'编制:纸面底部落款①,建单预填当前账号姓名、提交审批刷成提交人(2026-12-01 用户口径「编制要为当前帐号的姓名」)'),
        (N'qc_jjf', N'产品开发部性能意见结论', N'产品开发部-性能意见结论:纸面「同意使用/不同意使用」勾选值(2026-12-01)'),
        (N'qc_jjf', N'产品开发部工艺意见结论', N'产品开发部-工艺意见结论:纸面「同意使用/不同意使用」勾选值(2026-12-01)'),
        (N'qc_jjf', N'品质部意见结论', N'品质部意见结论:纸面「同意使用/不同意使用」勾选值(2026-12-01)'),
        (N'qc_scp', N'编制人', N'编制:纸面底部落款①,建单预填当前账号姓名、提交审批刷成提交人(2026-12-01)'),
        (N'qc_scp', N'材料来源描述责任人', N'材料来源描述落款责任人:一．材料来源描述章节签名,与测试结果分开填(2026-12-01)'),
        (N'qc_scp', N'测试结果责任人', N'测试结果落款责任人:二．测试结果章节签名(2026-12-01)'),
        (N'qc_scp', N'研发部意见结论', N'研发部意见结论:纸面「同意使用/不同意使用」勾选值(2026-12-01)'),
        (N'qc_scp', N'产品开发部意见结论', N'产品开发部意见结论:纸面「同意使用/不同意使用」勾选值(2026-12-01)'),
        (N'qc_scp', N'品质部意见结论', N'品质部意见结论:纸面「同意使用/不同意使用」勾选值(2026-12-01)'),
        (N'qc_scy', N'异常描述签名', N'异常描述签名:该章节落款人,可手填(2026-12-01 用户口径「签名需要修改」)'),
        (N'qc_scy', N'原因分析签名', N'原因分析签名:该章节落款人,可手填(2026-12-01)'),
        (N'qc_scy', N'改善对策签名', N'改善对策签名:该章节落款人,可手填(2026-12-01)'),
        (N'qc_scy', N'效果跟踪签名', N'效果跟踪签名:该章节落款人,可手填(2026-12-01)'),
        (N'qc_scy', N'品质部意见签名', N'品质部意见签名:该章节落款人,可手填(2026-12-01)')
    ) AS v(tbl, col, [desc]);
OPEN cur;
FETCH NEXT FROM cur INTO @t, @col, @desc;
WHILE @@FETCH_STATUS = 0
BEGIN
    SET @obj = OBJECT_ID(N'dbo.' + @t);
    IF COL_LENGTH(N'dbo.' + @t, @col) IS NOT NULL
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

/* ═════════ D. yj_field 登记 ═════════ */
/* D0. 紧急放行通知单「责任人」恢复可改(2026-12-01「责任人要能修改」);
       试产材料使用申请单「责任人」本就是可改,这里兜底置 1(幂等)。 */
UPDATE yj_field SET editable = 1
 WHERE panel_code IN (N'QC_JJF', N'QC_SCP') AND col_name = N'责任人';
PRINT N'[ok] QC_JJF/QC_SCP.责任人 editable=1';
GO

/* D1. QC_BHZ */
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_BHZ' AND col_name = N'问题描述责任人')
    INSERT INTO yj_field (panel_code, col_name, label, data_type, place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_BHZ', N'问题描述责任人', N'问题描述责任人', N'文本', N'header', 81, 100, 1, 0, 0, 1);
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_BHZ' AND col_name = N'原因分析责任人')
    INSERT INTO yj_field (panel_code, col_name, label, data_type, place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_BHZ', N'原因分析责任人', N'原因分析责任人', N'文本', N'header', 82, 100, 1, 0, 0, 1);
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_BHZ' AND col_name = N'性能验证责任人')
    INSERT INTO yj_field (panel_code, col_name, label, data_type, place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_BHZ', N'性能验证责任人', N'性能验证责任人', N'文本', N'header', 83, 100, 1, 0, 0, 1);
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_BHZ' AND col_name = N'处理意见责任人')
    INSERT INTO yj_field (panel_code, col_name, label, data_type, place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_BHZ', N'处理意见责任人', N'处理意见责任人', N'文本', N'header', 84, 100, 1, 0, 0, 1);
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_BHZ' AND col_name = N'改善效果验证责任人')
    INSERT INTO yj_field (panel_code, col_name, label, data_type, place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_BHZ', N'改善效果验证责任人', N'改善效果验证责任人', N'文本', N'header', 85, 100, 1, 0, 0, 1);
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_BHZ' AND col_name = N'研发部意见结论')
    INSERT INTO yj_field (panel_code, col_name, label, data_type, place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_BHZ', N'研发部意见结论', N'研发部意见结论', N'文本', N'header', 131, 100, 1, 0, 0, 1);
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_BHZ' AND col_name = N'产品开发部意见结论')
    INSERT INTO yj_field (panel_code, col_name, label, data_type, place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_BHZ', N'产品开发部意见结论', N'产品开发部意见结论', N'文本', N'header', 141, 100, 1, 0, 0, 1);
GO

/* D2. QC_BHC:部门结论(不合格报告单号已在 A 段下线) */
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_BHC' AND col_name = N'产品开发部性能意见结论')
    INSERT INTO yj_field (panel_code, col_name, label, data_type, place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_BHC', N'产品开发部性能意见结论', N'产品开发部性能意见结论', N'文本', N'header', 161, 100, 1, 0, 0, 1);
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_BHC' AND col_name = N'产品开发部工艺意见结论')
    INSERT INTO yj_field (panel_code, col_name, label, data_type, place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_BHC', N'产品开发部工艺意见结论', N'产品开发部工艺意见结论', N'文本', N'header', 171, 100, 1, 0, 0, 1);
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_BHC' AND col_name = N'销售部意见结论')
    INSERT INTO yj_field (panel_code, col_name, label, data_type, place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_BHC', N'销售部意见结论', N'销售部意见结论', N'文本', N'header', 181, 100, 1, 0, 0, 1);
GO

/* D3. QC_JJF:编制人(只读落款) + 三个部门结论 */
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_JJF' AND col_name = N'编制人')
    INSERT INTO yj_field (panel_code, col_name, label, data_type, place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_JJF', N'编制人', N'编制人', N'文本', N'header', 131, 120, 0, 0, 0, 1);
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_JJF' AND col_name = N'产品开发部性能意见结论')
    INSERT INTO yj_field (panel_code, col_name, label, data_type, place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_JJF', N'产品开发部性能意见结论', N'产品开发部性能意见结论', N'文本', N'header', 91, 100, 1, 0, 0, 1);
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_JJF' AND col_name = N'产品开发部工艺意见结论')
    INSERT INTO yj_field (panel_code, col_name, label, data_type, place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_JJF', N'产品开发部工艺意见结论', N'产品开发部工艺意见结论', N'文本', N'header', 101, 100, 1, 0, 0, 1);
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_JJF' AND col_name = N'品质部意见结论')
    INSERT INTO yj_field (panel_code, col_name, label, data_type, place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_JJF', N'品质部意见结论', N'品质部意见结论', N'文本', N'header', 111, 100, 1, 0, 0, 1);
GO

/* D4. QC_SCP:编制人(只读落款) + 两处落款责任人 + 三个部门结论 */
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_SCP' AND col_name = N'编制人')
    INSERT INTO yj_field (panel_code, col_name, label, data_type, place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_SCP', N'编制人', N'编制人', N'文本', N'header', 75, 120, 0, 0, 0, 1);
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_SCP' AND col_name = N'材料来源描述责任人')
    INSERT INTO yj_field (panel_code, col_name, label, data_type, place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_SCP', N'材料来源描述责任人', N'材料来源描述责任人', N'文本', N'header', 81, 100, 1, 0, 0, 1);
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_SCP' AND col_name = N'测试结果责任人')
    INSERT INTO yj_field (panel_code, col_name, label, data_type, place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_SCP', N'测试结果责任人', N'测试结果责任人', N'文本', N'header', 91, 100, 1, 0, 0, 1);
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_SCP' AND col_name = N'研发部意见结论')
    INSERT INTO yj_field (panel_code, col_name, label, data_type, place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_SCP', N'研发部意见结论', N'研发部意见结论', N'文本', N'header', 101, 100, 1, 0, 0, 1);
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_SCP' AND col_name = N'产品开发部意见结论')
    INSERT INTO yj_field (panel_code, col_name, label, data_type, place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_SCP', N'产品开发部意见结论', N'产品开发部意见结论', N'文本', N'header', 111, 100, 1, 0, 0, 1);
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_SCP' AND col_name = N'品质部意见结论')
    INSERT INTO yj_field (panel_code, col_name, label, data_type, place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_SCP', N'品质部意见结论', N'品质部意见结论', N'文本', N'header', 121, 100, 1, 0, 0, 1);
GO

/* D5. QC_SCY:五处签名各一列(可手填;底部「编制」仍绑编制人) */
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_SCY' AND col_name = N'异常描述签名')
    INSERT INTO yj_field (panel_code, col_name, label, data_type, place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_SCY', N'异常描述签名', N'异常描述签名', N'文本', N'header', 71, 100, 1, 0, 0, 1);
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_SCY' AND col_name = N'原因分析签名')
    INSERT INTO yj_field (panel_code, col_name, label, data_type, place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_SCY', N'原因分析签名', N'原因分析签名', N'文本', N'header', 81, 100, 1, 0, 0, 1);
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_SCY' AND col_name = N'改善对策签名')
    INSERT INTO yj_field (panel_code, col_name, label, data_type, place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_SCY', N'改善对策签名', N'改善对策签名', N'文本', N'header', 91, 100, 1, 0, 0, 1);
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_SCY' AND col_name = N'效果跟踪签名')
    INSERT INTO yj_field (panel_code, col_name, label, data_type, place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_SCY', N'效果跟踪签名', N'效果跟踪签名', N'文本', N'header', 101, 100, 1, 0, 0, 1);
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_SCY' AND col_name = N'品质部意见签名')
    INSERT INTO yj_field (panel_code, col_name, label, data_type, place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_SCY', N'品质部意见签名', N'品质部意见签名', N'文本', N'header', 111, 100, 1, 0, 0, 1);
GO

/* ═════════ E. 字段译名(AGENTS §2.1:新增字段至少 en,zh-TW 一并给) ═════════ */
DECLARE @k nvarchar(100), @en nvarchar(200), @tw nvarchar(200);
DECLARE tcur CURSOR LOCAL FAST_FORWARD FOR
    SELECT * FROM (VALUES
        (N'研发部意见结论',            N'R&D Dept Conclusion',            N'研發部意見結論'),
        (N'产品开发部意见结论',        N'Product Development Conclusion', N'產品開發部意見結論'),
        (N'产品开发部性能意见结论',    N'Product Dev. Performance Conclusion', N'產品開發部性能意見結論'),
        (N'产品开发部工艺意见结论',    N'Product Dev. Process Conclusion', N'產品開發部工藝意見結論'),
        (N'销售部意见结论',            N'Sales Dept Conclusion',          N'銷售部意見結論'),
        (N'品质部意见结论',            N'Quality Dept Conclusion',        N'品質部意見結論'),
        (N'材料来源描述责任人',        N'Material Source Description Owner', N'材料來源描述責任人'),
        (N'测试结果责任人',            N'Test Result Owner',              N'測試結果責任人'),
        (N'异常描述签名',              N'Abnormality Description Signature', N'異常描述簽名'),
        (N'原因分析签名',              N'Cause Analysis Signature',       N'原因分析簽名'),
        (N'改善对策签名',              N'Corrective Action Signature',    N'改善對策簽名'),
        (N'效果跟踪签名',              N'Effect Tracking Signature',      N'效果跟蹤簽名'),
        (N'品质部意见签名',            N'Quality Dept Opinion Signature', N'品質部意見簽名'),
        (N'编制人',                    N'Prepared By',                    N'編制人')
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

/* ═════════ F. 存量回填(只从原共用列复制一次;IS NULL 才写) ═════════ */
UPDATE qc_bhz SET
    [问题描述责任人]     = ISNULL([问题描述责任人],     [责任人]),
    [原因分析责任人]     = ISNULL([原因分析责任人],     [责任人]),
    [性能验证责任人]     = ISNULL([性能验证责任人],     [责任人]),
    [处理意见责任人]     = ISNULL([处理意见责任人],     [责任人]),
    [改善效果验证责任人] = ISNULL([改善效果验证责任人], [责任人])
 WHERE ISNULL(asp_cancel, 'N') <> 'Y'
   AND ISNULL([责任人], N'') <> N''
   AND ([问题描述责任人] IS NULL OR [原因分析责任人] IS NULL OR [性能验证责任人] IS NULL
        OR [处理意见责任人] IS NULL OR [改善效果验证责任人] IS NULL);
PRINT N'[backfill] qc_bhz 五处落款 ← 责任人';
GO
UPDATE qc_scp SET
    [材料来源描述责任人] = ISNULL([材料来源描述责任人], [责任人]),
    [测试结果责任人]     = ISNULL([测试结果责任人],     [责任人])
 WHERE ISNULL(asp_cancel, 'N') <> 'Y'
   AND ISNULL([责任人], N'') <> N''
   AND ([材料来源描述责任人] IS NULL OR [测试结果责任人] IS NULL);
PRINT N'[backfill] qc_scp 两处落款 ← 责任人';
GO
UPDATE qc_scy SET
    [异常描述签名] = ISNULL([异常描述签名], [编制人]),
    [原因分析签名] = ISNULL([原因分析签名], [编制人]),
    [改善对策签名] = ISNULL([改善对策签名], [编制人]),
    [效果跟踪签名] = ISNULL([效果跟踪签名], [编制人]),
    [品质部意见签名] = ISNULL([品质部意见签名], [编制人])
 WHERE ISNULL(asp_cancel, 'N') <> 'Y'
   AND ISNULL([编制人], N'') <> N''
   AND ([异常描述签名] IS NULL OR [原因分析签名] IS NULL OR [改善对策签名] IS NULL
        OR [效果跟踪签名] IS NULL OR [品质部意见签名] IS NULL);
PRINT N'[backfill] qc_scy 五处签名 ← 编制人';
GO

/* ═════════ G. 自检 ═════════ */
DECLARE @fail nvarchar(400) = N'';
DECLARE @expect TABLE (tbl sysname, col sysname);
INSERT INTO @expect (tbl, col) VALUES
    (N'qc_bhz', N'问题描述责任人'), (N'qc_bhz', N'原因分析责任人'), (N'qc_bhz', N'性能验证责任人'),
    (N'qc_bhz', N'处理意见责任人'), (N'qc_bhz', N'改善效果验证责任人'),
    (N'qc_bhz', N'研发部意见结论'), (N'qc_bhz', N'产品开发部意见结论'),
    (N'qc_bhc', N'产品开发部性能意见结论'), (N'qc_bhc', N'产品开发部工艺意见结论'), (N'qc_bhc', N'销售部意见结论'),
    (N'qc_jjf', N'编制人'), (N'qc_jjf', N'产品开发部性能意见结论'),
    (N'qc_jjf', N'产品开发部工艺意见结论'), (N'qc_jjf', N'品质部意见结论'),
    (N'qc_scp', N'编制人'), (N'qc_scp', N'材料来源描述责任人'), (N'qc_scp', N'测试结果责任人'),
    (N'qc_scp', N'研发部意见结论'), (N'qc_scp', N'产品开发部意见结论'), (N'qc_scp', N'品质部意见结论'),
    (N'qc_scy', N'异常描述签名'), (N'qc_scy', N'原因分析签名'), (N'qc_scy', N'改善对策签名'),
    (N'qc_scy', N'效果跟踪签名'), (N'qc_scy', N'品质部意见签名');

SELECT @fail = @fail + N'缺列[' + e.tbl + N'.' + e.col + N'] '
  FROM @expect e
 WHERE COL_LENGTH(N'dbo.' + e.tbl, e.col) IS NULL;

DECLARE @fieldN int = (SELECT COUNT(*) FROM yj_field
    WHERE (panel_code = N'QC_BHZ' AND col_name IN (N'问题描述责任人', N'原因分析责任人', N'性能验证责任人', N'处理意见责任人', N'改善效果验证责任人', N'研发部意见结论', N'产品开发部意见结论'))
       OR (panel_code = N'QC_BHC' AND col_name IN (N'产品开发部性能意见结论', N'产品开发部工艺意见结论', N'销售部意见结论'))
       OR (panel_code = N'QC_JJF' AND col_name IN (N'编制人', N'产品开发部性能意见结论', N'产品开发部工艺意见结论', N'品质部意见结论'))
       OR (panel_code = N'QC_SCP' AND col_name IN (N'编制人', N'材料来源描述责任人', N'测试结果责任人', N'研发部意见结论', N'产品开发部意见结论', N'品质部意见结论'))
       OR (panel_code = N'QC_SCY' AND col_name IN (N'异常描述签名', N'原因分析签名', N'改善对策签名', N'效果跟踪签名', N'品质部意见签名')));
IF @fieldN <> 25 SET @fail = @fail + N'yj_field 新登记 ' + CAST(@fieldN AS nvarchar(10)) + N' 条(应 25) ';

DECLARE @transN int = (SELECT COUNT(DISTINCT ref_key) FROM yj_translation
    WHERE scope = 'field' AND locale = 'en'
      AND ref_key IN (N'研发部意见结论', N'产品开发部意见结论', N'产品开发部性能意见结论', N'产品开发部工艺意见结论',
                      N'销售部意见结论', N'品质部意见结论', N'材料来源描述责任人', N'测试结果责任人',
                      N'异常描述签名', N'原因分析签名', N'改善对策签名', N'效果跟踪签名', N'品质部意见签名', N'编制人'));
IF @transN < 14 SET @fail = @fail + N'英文译名 ' + CAST(@transN AS nvarchar(10)) + N'/14 ';

DECLARE @prepEditable int = (SELECT COUNT(*) FROM yj_field
    WHERE panel_code IN (N'QC_JJF', N'QC_SCP') AND col_name = N'责任人' AND editable = 1);
IF @prepEditable <> 2 SET @fail = @fail + N'JJF/SCP 责任人可编辑 ' + CAST(@prepEditable AS nvarchar(10)) + N'/2 ';

DECLARE @dropped int = (SELECT COUNT(*) FROM yj_field
    WHERE panel_code IN (N'QC_BHC', N'QC_BHCP') AND col_name = N'不合格报告单号');
IF @dropped <> 0 SET @fail = @fail + N'不合格报告单号 字段行残留 ' + CAST(@dropped AS nvarchar(10)) + N' ';

DECLARE @db sysname = DB_NAME();
IF @fail = N''
    RAISERROR(N'[PASS] %s 质量单据分章节签名/编制人/部门意见勾选已就绪(25 列 + 25 字段 + 译名 + 回填)', 10, 1, @db);
ELSE
    RAISERROR(N'[FAIL] %s %s', 16, 1, @db, @fail);
GO
