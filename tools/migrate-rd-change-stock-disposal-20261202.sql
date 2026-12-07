/*
 * migrate-rd-change-stock-disposal-20261202.sql
 *
 * 目的：产品变更申请表（RD_CHANGE / YJ-QR-130）第四段按用户口径改版 ——
 *   旧「四、相关变更」（单行长文本）**整段下线**，换成「四、库存产品处理方式」表格：
 *
 *                        数量        处理方式
 *       □ 原料      [______]      [继续使用/返工/报废/降级/待定]
 *       □ 半成品    [______]      [继续使用/返工/报废/降级/待定]
 *       □ 成品      [______]      [继续使用/返工/报废/降级/待定]
 *
 * 用户口径（2026-12-02 第 6 条）：
 *   「相关变更这一段去掉，改成库存产品处理方式：原料、半成品、成品 三行，
 *     每行一个勾选框、一个数量、一个处理方式」。
 *
 * 落点分三块：
 *   ① **勾选框** → rd_change_head 新增 3 个 bit 列：原料启用 / 半成品启用 / 成品启用
 *      （label 与物理列名**同名**，避开「label ≠ col_name ⇒ 前端取不到值 / 保存静默丢值」那个老坑，
 *        见 AGENTS §5①）；yj_field 登记为 hidden=1 + visible=0 —— 纸面自己画勾选框，
 *        不进通用表单/列表（否则同一张单会出现两个「原料启用」输入口）。
 *   ② **数量 / 处理方式** → 复用**已有字段**：原料数量 / 原料处理方式 / 半成品数量 /
 *      半成品处理方式 / 成品数量 / 成品处理方式（rd_change_head 早在 2026 年就建好列、也登记过
 *      yj_field；2026-11-11 只是从纸面撤下，本轮重新上纸，**不需要**再动库结构）。
 *      处理方式的下拉仍是原来的 dict_sql：继续使用 / 返工 / 报废 / 降级 / 待定。
 *   ③ **旧「相关变更」** → yj_field 置 hidden=1 + visible=0（受控与「显隐同开同关」口径一致），
 *      **物理列 相关变更 保留不删**：历史单据已填的内容不丢，只是不再上纸、不再进保存载荷。
 *      （前端纸面配置已把该段整段替换，见 recordSheetConfigs.js 的 RD_CHANGE.tailSections。）
 *
 * 幂等：全部带 COL_LENGTH / NOT EXISTS 守卫，重复执行无副作用（不重建列、不覆盖译名）。
 * 执行：两个账套都要跑（HSDZ_MES / HSDZ_MES_TEST）——
 *   cd tools && java -cp lib/mssql-jdbc.jar SqlRunner.java
 *     "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=false" yinjia <pass>
 *     migrate-rd-change-stock-disposal-20261202.sql
 *
 * ⚠ 别把本条加进 tools/db-migrations.txt 之外的地方：迁移链唯一权威就是那份清单（本任务不改它）。
 */

SET NOCOUNT ON;
SET XACT_ABORT ON;

/* ══ ① 前置：表与既有字段必须存在（缺了就明确报错，别静默跑成"什么都没做"）══ */
IF OBJECT_ID('dbo.rd_change_head') IS NULL
BEGIN
    RAISERROR(N'[rd-change-stock] 找不到 dbo.rd_change_head —— 该账套没有产品变更申请单，先确认连的是哪个库', 16, 1);
    RETURN;
END

DECLARE @missCols nvarchar(400) = N'';
IF COL_LENGTH('dbo.rd_change_head', N'原料数量')     IS NULL SET @missCols += N' 原料数量';
IF COL_LENGTH('dbo.rd_change_head', N'原料处理方式') IS NULL SET @missCols += N' 原料处理方式';
IF COL_LENGTH('dbo.rd_change_head', N'半成品数量')   IS NULL SET @missCols += N' 半成品数量';
IF COL_LENGTH('dbo.rd_change_head', N'半成品处理方式') IS NULL SET @missCols += N' 半成品处理方式';
IF COL_LENGTH('dbo.rd_change_head', N'成品数量')     IS NULL SET @missCols += N' 成品数量';
IF COL_LENGTH('dbo.rd_change_head', N'成品处理方式') IS NULL SET @missCols += N' 成品处理方式';
IF @missCols <> N''
BEGIN
    RAISERROR(N'[rd-change-stock] rd_change_head 缺少已有列：%s —— 本脚本只补勾选框，不补这些历史列', 16, 1, @missCols);
    RETURN;
END
PRINT '[rd-change-stock] 前置通过：rd_change_head 与 6 个数量/处理方式列都在';
GO

/* ══ ② 三个勾选框列（bit，非空 + 默认 0；已有行自动填 0 = 未勾选）══
   列名与 yj_field.label **同名**（数据键 = label = 物理列名），
   这样前端 head['原料启用'] 取到的就是这一列，保存时 labelsToCols 按同名反查也不会错位。 */
IF COL_LENGTH('dbo.rd_change_head', N'原料启用') IS NULL
    EXEC sp_executesql N'ALTER TABLE dbo.rd_change_head ADD [原料启用] bit NOT NULL CONSTRAINT [DF_rd_change_head_原料启用] DEFAULT 0';
GO
IF COL_LENGTH('dbo.rd_change_head', N'半成品启用') IS NULL
    EXEC sp_executesql N'ALTER TABLE dbo.rd_change_head ADD [半成品启用] bit NOT NULL CONSTRAINT [DF_rd_change_head_半成品启用] DEFAULT 0';
GO
IF COL_LENGTH('dbo.rd_change_head', N'成品启用') IS NULL
    EXEC sp_executesql N'ALTER TABLE dbo.rd_change_head ADD [成品启用] bit NOT NULL CONSTRAINT [DF_rd_change_head_成品启用] DEFAULT 0';
GO
PRINT '[rd-change-stock] 原料启用 / 半成品启用 / 成品启用 三列就位（幂等）';
GO

/* ══ ③ 登记三个字段（hidden + 不进列表：纸面自定义渲染，进通用表单就会出现第二个输入口）══ */
DECLARE @fields TABLE (label nvarchar(60) PRIMARY KEY, seq int, en nvarchar(80), descr nvarchar(200));
INSERT INTO @fields (label, seq, en, descr) VALUES
    (N'原料启用',   126, N'Raw material included',      N'库存产品处理方式：是否涉及原料（纸面勾选框，勾了才填原料数量/处理方式）'),
    (N'半成品启用', 127, N'Semi-finished goods included', N'库存产品处理方式：是否涉及半成品（纸面勾选框，勾了才填半成品数量/处理方式）'),
    (N'成品启用',   128, N'Finished goods included',      N'库存产品处理方式：是否涉及成品（纸面勾选框，勾了才填成品数量/处理方式）');

/* 已有同名 label 的行不再插入（幂等）；label 与 col_name 同名的口径写死，防别人按 item 名另起一行 */
INSERT INTO yj_field (panel_code, col_name, label, label_en, data_type, place, seq, editable, required, hidden, visible)
SELECT N'RD_CHANGE', f.label, f.label, f.en, N'是否', N'header', f.seq, 1, 0, 1, 0
FROM @fields f
WHERE NOT EXISTS (SELECT 1 FROM yj_field x
                  WHERE x.panel_code = N'RD_CHANGE' AND (x.label = f.label OR x.col_name = f.label));
PRINT '[rd-change-stock] yj_field inserted = ' + CAST(@@ROWCOUNT AS nvarchar(10));

/* 已存在但被改成"可见/可进表单"的，拉回 纸面自定义渲染口径（防人工在字段管理里点开） */
UPDATE yj_field
   SET hidden = 1, visible = 0, data_type = N'是否', place = N'header', col_name = label
 WHERE panel_code = N'RD_CHANGE'
   AND label IN (SELECT label FROM @fields)
   AND (ISNULL(hidden, 0) <> 1 OR ISNULL(visible, 1) <> 0 OR ISNULL(data_type, N'') <> N'是否'
        OR ISNULL(place, N'') <> N'header' OR col_name <> label);
PRINT '[rd-change-stock] yj_field normalized = ' + CAST(@@ROWCOUNT AS nvarchar(10));

/* ══ ④ 旧「四、相关变更」下线：**只隐藏，不删列、不删值** ══
   · 纸面配置已把整段替换成库存产品处理方式（recordSheetConfigs.js），此处同步元数据；
   · hidden + visible 同开同关是仓库口径（PanelConfigService 的表头调整就按这个写）；
   · 物理列 相关变更 保留：历史单据已填的内容仍在库里，随时可恢复上纸。 */
UPDATE yj_field
   SET hidden = 1, visible = 0
 WHERE panel_code = N'RD_CHANGE' AND label = N'相关变更'
   AND (ISNULL(hidden, 0) <> 1 OR ISNULL(visible, 1) <> 0);
PRINT '[rd-change-stock] 相关变更 已下线(hidden=1, visible=0) = ' + CAST(@@ROWCOUNT AS nvarchar(10));

/* ══ ⑤ 多语言（AGENTS §2.1：新增字段必须同批交付译名，至少 en）══
   两段：
     · scope='field' —— 3 个新字段的字段名（字段管理/表头调整里显示）；
     · scope='ui'    —— 纸面新增的显示文案（分段标题 / 三种物料类型 / 输入提示）。
       `tt()` 未命中的键会走 /locale/dict 查 ui、field 两张表 ⇒ 落在这里即对全部语言生效
       （机翻兜底，可人工校对升级）。 */
DECLARE @tr TABLE (scope nvarchar(20), ref_key nvarchar(200), en nvarchar(200), src nvarchar(10));
INSERT INTO @tr (scope, ref_key, en, src) VALUES
    (N'field', N'原料启用',   N'Raw material included',        N'manual'),
    (N'field', N'半成品启用', N'Semi-finished goods included',  N'manual'),
    (N'field', N'成品启用',   N'Finished goods included',       N'manual'),
    (N'ui', N'四、库存产品处理方式', N'IV. Disposal of Stock Products', N'manual'),
    (N'ui', N'原料',   N'Raw material',        N'manual'),
    (N'ui', N'半成品', N'Semi-finished goods', N'manual'),
    (N'ui', N'成品',   N'Finished goods',      N'manual'),
    (N'ui', N'填写数量',     N'Enter quantity',      N'manual'),
    (N'ui', N'选择处理方式', N'Select disposition',  N'manual'),
    (N'ui', N'会签人部门映射加载失败，部门评审行未自动带入', N'Failed to load the signer department mapping; department review rows were not filled in automatically', N'manual');

INSERT INTO yj_translation (scope, ref_key, locale, text, source)
SELECT t.scope, t.ref_key, N'en', t.en, t.src
FROM @tr t
WHERE NOT EXISTS (SELECT 1 FROM yj_translation x
                  WHERE x.scope = t.scope AND x.ref_key = t.ref_key AND x.locale = N'en');
PRINT '[rd-change-stock] translations inserted = ' + CAST(@@ROWCOUNT AS nvarchar(10));

/* ══ ⑥ 列注明（数据库规范：动过的列要能说清用途）══ */
DECLARE @tbl sysname = N'rd_change_head', @col sysname, @desc nvarchar(200);
DECLARE cur CURSOR LOCAL FAST_FORWARD FOR SELECT label, descr FROM @fields;
OPEN cur;
FETCH NEXT FROM cur INTO @col, @desc;
WHILE @@FETCH_STATUS = 0
BEGIN
    IF NOT EXISTS (SELECT 1 FROM sys.extended_properties
                   WHERE major_id = OBJECT_ID(@tbl)
                     AND minor_id = COLUMNPROPERTY(OBJECT_ID(@tbl), @col, 'ColumnId')
                     AND name = 'MS_Description')
        EXEC sp_addextendedproperty N'MS_Description', @desc, N'SCHEMA', N'dbo', N'TABLE', @tbl, N'COLUMN', @col;
    ELSE
        EXEC sp_updateextendedproperty N'MS_Description', @desc, N'SCHEMA', N'dbo', N'TABLE', @tbl, N'COLUMN', @col;
    FETCH NEXT FROM cur INTO @col, @desc;
END
CLOSE cur; DEALLOCATE cur;
PRINT '[rd-change-stock] 三个新列的 MS_Description 已写';
GO

/* ══ ⑦ 自检（三态：不存在=报错 / 存在但不对=报错 / 全对=通过）══ */
DECLARE @bad nvarchar(600) = N'';

/* 7.1 三个 bit 列必须都在，且 bit 类型 */
IF COL_LENGTH('dbo.rd_change_head', N'原料启用') IS NULL SET @bad += N' 缺列 原料启用';
IF COL_LENGTH('dbo.rd_change_head', N'半成品启用') IS NULL SET @bad += N' 缺列 半成品启用';
IF COL_LENGTH('dbo.rd_change_head', N'成品启用') IS NULL SET @bad += N' 缺列 成品启用';
IF @bad = N'' AND EXISTS (
    SELECT 1 FROM sys.columns c JOIN sys.types t ON t.user_type_id = c.user_type_id
    WHERE c.object_id = OBJECT_ID('dbo.rd_change_head')
      AND c.name IN (N'原料启用', N'半成品启用', N'成品启用') AND t.name <> 'bit')
    SET @bad += N' 三个启用列的类型不是 bit';

/* 7.2 三个字段必须已登记，且 hidden / visible / data_type / place 是纸面自定义渲染口径 */
IF (SELECT COUNT(*) FROM yj_field
     WHERE panel_code = N'RD_CHANGE' AND label IN (N'原料启用', N'半成品启用', N'成品启用')) <> 3
    SET @bad += N' yj_field 未登记齐 3 个启用字段';
IF EXISTS (SELECT 1 FROM yj_field
            WHERE panel_code = N'RD_CHANGE' AND label IN (N'原料启用', N'半成品启用', N'成品启用')
              AND (ISNULL(hidden, 0) <> 1 OR ISNULL(visible, 1) <> 0 OR ISNULL(data_type, N'') <> N'是否'
                   OR ISNULL(place, N'') <> N'header' OR col_name <> label))
    SET @bad += N' 启用字段的 hidden/visible/data_type/place/col_name 不符口径';

/* 7.3 数量/处理方式 6 个已有字段仍在册（被谁删了要当场知道） */
IF (SELECT COUNT(*) FROM yj_field
     WHERE panel_code = N'RD_CHANGE'
       AND label IN (N'原料数量', N'原料处理方式', N'半成品数量', N'半成品处理方式', N'成品数量', N'成品处理方式')) <> 6
    SET @bad += N' 数量/处理方式 6 个字段没登记齐';

/* 7.4 旧「相关变更」必须已下线（不存在也算通过：字段被删掉时这里 print 提示，不报错） */
IF EXISTS (SELECT 1 FROM yj_field
            WHERE panel_code = N'RD_CHANGE' AND label = N'相关变更'
              AND (ISNULL(hidden, 0) <> 1 OR ISNULL(visible, 1) <> 0))
    SET @bad += N' 相关变更 未下线(hidden=1/visible=0)';
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'RD_CHANGE' AND label = N'相关变更')
    PRINT '[rd-change-stock] 提示：该账套已无「相关变更」字段行（视为已下线）';

/* 7.5 译名齐（en） */
IF (SELECT COUNT(*) FROM yj_translation
     WHERE locale = N'en' AND ((scope = N'field' AND ref_key IN (N'原料启用', N'半成品启用', N'成品启用'))
                             OR (scope = N'ui' AND ref_key IN (N'四、库存产品处理方式', N'原料', N'半成品', N'成品',
                                                                 N'填写数量', N'选择处理方式',
                                                                 N'会签人部门映射加载失败，部门评审行未自动带入')))) <> 10
    SET @bad += N' en 译名不齐(应 10 条:3 字段 + 7 界面)';

IF @bad <> N''
BEGIN
    RAISERROR(N'[rd-change-stock] 自检失败：%s', 16, 1, @bad);
    RETURN;
END

/* 自检结果用 **结果集** 输出(而不是只 PRINT):SqlRunner / sqlcmd / DbSync 都能留下来当证据。 */
SELECT N'[rd-change-stock] 自检' AS check_name,
       N'PASS' AS result,
       (SELECT COUNT(*) FROM sys.columns
         WHERE object_id = OBJECT_ID('dbo.rd_change_head')
           AND name IN (N'原料启用', N'半成品启用', N'成品启用'))                                AS bit_cols,
       (SELECT COUNT(*) FROM yj_field
         WHERE panel_code = N'RD_CHANGE' AND label IN (N'原料启用', N'半成品启用', N'成品启用')
           AND ISNULL(hidden, 0) = 1 AND ISNULL(visible, 1) = 0)                                AS hidden_fields,
       (SELECT COUNT(*) FROM yj_field
         WHERE panel_code = N'RD_CHANGE'
           AND label IN (N'原料数量', N'原料处理方式', N'半成品数量', N'半成品处理方式',
                         N'成品数量', N'成品处理方式'))                                        AS qty_way_fields,
       (SELECT COUNT(*) FROM yj_field
         WHERE panel_code = N'RD_CHANGE' AND label = N'相关变更'
           AND ISNULL(hidden, 0) = 1 AND ISNULL(visible, 1) = 0)                                AS rel_change_retired,
       (SELECT COUNT(*) FROM yj_translation WHERE locale = N'en' AND scope = N'field'
           AND ref_key IN (N'原料启用', N'半成品启用', N'成品启用'))                             AS en_field_tr,
       (SELECT COUNT(*) FROM yj_translation WHERE locale = N'en' AND scope = N'ui'
           AND ref_key IN (N'四、库存产品处理方式', N'原料', N'半成品', N'成品',
                           N'填写数量', N'选择处理方式',
                           N'会签人部门映射加载失败，部门评审行未自动带入'))                     AS en_ui_tr;
GO
