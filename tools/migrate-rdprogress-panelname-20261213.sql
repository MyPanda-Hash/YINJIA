/* 「项目控制列表」面板名对齐（2026-12-13 用户报障）
 *   用户点左侧目录「项目控制列表」（RD_PROGRESS 产品开发二三四级矩阵），但页面/页签标题显示
 *   「项目进度查询」——因为标题取的是 yj_panel.panel_name，而该列还停在与「项目进度查询」
 *   （/rd/projectFlow 流程查询页）混淆的旧值。用户口径：「是哪个目录就显示哪个目录名字」。
 *   幂等：重复执行只是把同一个值再写一次。两账套都执行。
 */
UPDATE dbo.yj_panel SET panel_name = N'项目控制列表' WHERE panel_code = N'RD_PROGRESS';
