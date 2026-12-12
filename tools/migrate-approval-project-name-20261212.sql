/* 「立项申请表」新增「项目名称」栏（2026-12-12 用户口径）
 *   原话：「在客户名和立项背景之间加一栏：项目名称」；配套口径：项目进度查询的「项目名称」改为
 *   引用这一栏（原先取实施计划名称/机型），并单列「客户名」。
 *   幂等：列已存在则跳过；yj_field 已存在则只对齐顺序/可见性。两账套都执行。
 */
IF COL_LENGTH('dbo.rd_approval', N'项目名称') IS NULL
    ALTER TABLE dbo.rd_approval ADD [项目名称] nvarchar(200) NULL;

IF NOT EXISTS (SELECT 1 FROM dbo.yj_field WHERE panel_code = 'RD_APPROVAL' AND label = N'项目名称' AND place = 'header')
    INSERT INTO dbo.yj_field (panel_code, label, col_name, data_type, place, seq, width, editable, required, hidden, visible)
    VALUES ('RD_APPROVAL', N'项目名称', N'项目名称', N'文本', 'header', 35, 240, 1, 0, 0, 1);
ELSE
    UPDATE dbo.yj_field SET col_name = N'项目名称', seq = 35, visible = 1, editable = 1, hidden = 0
     WHERE panel_code = 'RD_APPROVAL' AND label = N'项目名称' AND place = 'header';
