/* migrate-selfmade-insp-catalog-20261204.sql(2026-12-04)
 *
 * 用户口径:「当前的检验数据记录（自制）也要增加一个待检验目录（自制），
 *           不使用原有的待检验目录防止冲突。」
 *
 * 落地:
 *   A. 只读视图 v_qc_self_catalog —— **一行 = 一张仍在检验中的自制检验数据记录**
 *      (草稿 / 审批中;已审核的不出现在待检验目录,到「检验数据记录（自制）」列表看)
 *   B. flat 面板 QC_SELF_CATALOG「待检验目录（自制）」(品质管理;只读:查询/导出/打印)
 *   C. yj_field 逐列登记(col_name = 视图物理列名)
 *   D. yj_role_panel 授权:照 QC_SELF_INSP_REC 的角色集合,权限只读
 *   E. 面板名 10 语言
 *
 * 为什么用视图而不是照 QC_CATALOG 再建一套 head/detail 表:
 *   · 自制链路**没有**检验单/暂收单两张单,完成状态天然由 qc_self_insp_rec 的审批状态决定
 *     (审核通过 = 已完成检验),不需要"完成"按钮和目录行同步;
 *   · 视图零同步、零冲突,也不会污染来料待检验目录 QC_CATALOG。
 *
 * 幂等:CREATE OR ALTER VIEW / 面板与字段 NOT EXISTS / 授权 NOT EXISTS / 译名 NOT EXISTS。
 * 两账套:HSDZ_MES → HSDZ_MES_TEST。
 * ========================================================================== */
SET NOCOUNT ON;
GO
PRINT N'== migrate-selfmade-insp-catalog-20261204 ==';
GO

/* ═════════ A. 待检验目录（自制）视图 ═════════ */
IF OBJECT_ID(N'dbo.qc_self_insp_rec', N'U') IS NULL
BEGIN
    PRINT N'[SKIP] qc_self_insp_rec 不存在(请先执行 migrate-selfmade-insp-rec-20261204.sql)';
END
ELSE
BEGIN
    EXEC(N'
CREATE OR ALTER VIEW dbo.v_qc_self_catalog AS
SELECT
    CAST(ROW_NUMBER() OVER (ORDER BY r.id DESC) AS bigint) AS id,
    ISNULL(r.[单据日期], N'''')        AS [单据日期],
    ISNULL(r.[单据编号], N'''')        AS [检验数据记录单号],
    ISNULL(r.[物料名称], N'''')        AS [物料名称],
    ISNULL(r.[物料编码], N'''')        AS [物料编码],
    ISNULL(r.[主批次], N'''')          AS [主批次],
    ISNULL(r.[物料批次], N'''')        AS [物料批次],
    ISNULL(r.[检验日期], N'''')        AS [检验日期],
    r.[送检数量],
    r.[合格数量],
    r.[不合格数量],
    ISNULL(r.[检验人], N'''')          AS [检验人],
    ISNULL(r.[检验结论], N'''')        AS [检验结论],
    N''正在检验中''                     AS [检验状态],
    CASE
        WHEN ISNULL(r.[检验结论], N'''') = N''不合格'' THEN N''否''
        WHEN ISNULL(r.[检验结论], N'''') = N''合格''   THEN N''是''
        ELSE N''''
    END                                AS [是否合格],
    ISNULL(r.[入库单号], N'''')        AS [入库单号],
    ISNULL(r.[不合格品处理单号], N'''') AS [不合格品处理单号],
    ISNULL(r.[来源单号], N'''')        AS [来源单号],
    ISNULL(r.[备注], N'''')            AS [备注]
  FROM dbo.qc_self_insp_rec r
  LEFT JOIN dbo.yj_doc_status s
         ON s.panel_code = N''QC_SELF_INSP_REC'' AND s.doc_no = r.[单据编号]
 WHERE ISNULL(r.asp_cancel, ''N'') <> ''Y''
   AND ISNULL(s.canceled, ''N'') <> ''Y''
   AND ISNULL(s.shr, '''') = ''''          -- 仍待检验:草稿 / 审批中
');
    PRINT N'[OK] 视图 v_qc_self_catalog 已创建/更新';
END
GO

/* 视图中文注明 */
IF OBJECT_ID(N'dbo.v_qc_self_catalog', N'V') IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM sys.extended_properties
                   WHERE major_id = OBJECT_ID(N'dbo.v_qc_self_catalog') AND minor_id = 0 AND name = N'MS_Description')
    EXEC sp_addextendedproperty N'MS_Description',
        N'待检验目录（自制）只读视图:一行 = 一张仍在检验中的自制检验数据记录(草稿/审批中)，头信息摊平，供查询/导出/打印；已审核的记录不再出现在这里(到「检验数据记录（自制）」列表查)(2026-12-04)',
        N'SCHEMA', N'dbo', N'VIEW', N'v_qc_self_catalog';
GO

/* ═════════ B. 面板登记(flat 只读报表) ═════════ */
IF OBJECT_ID(N'dbo.v_qc_self_catalog', N'V') IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM yj_panel WHERE panel_code = N'QC_SELF_CATALOG')
INSERT INTO yj_panel (panel_code, panel_name, category, mode, line_table, head_table, group_col, pk_col,
                      code_col, prefix, date_col, page_size, detail_key, module_group, panel_name_en, config)
VALUES (N'QC_SELF_CATALOG', N'待检验目录（自制）', N'报表', N'flat', N'v_qc_self_catalog', NULL, NULL, N'id',
        NULL, NULL, N'检验日期', 100, N'items', N'品质管理', N'In-house Pending Inspection List', NULL);

/* 幂等收口 */
UPDATE yj_panel
   SET panel_name = N'待检验目录（自制）', category = N'报表', mode = N'flat',
       line_table = N'v_qc_self_catalog', head_table = NULL, pk_col = N'id', code_col = NULL, prefix = NULL,
       date_col = N'检验日期', page_size = 100, detail_key = N'items', module_group = N'品质管理',
       panel_name_en = N'In-house Pending Inspection List'
 WHERE panel_code = N'QC_SELF_CATALOG'
   AND (ISNULL(panel_name, N'') <> N'待检验目录（自制）' OR ISNULL(mode, N'') <> N'flat'
        OR ISNULL(line_table, N'') <> N'v_qc_self_catalog' OR ISNULL(pk_col, N'') <> N'id'
        OR ISNULL(date_col, N'') <> N'检验日期' OR ISNULL(page_size, 0) <> 100);
GO

/* ═════════ C. 字段登记(col_name 必须 = 视图物理列名) ═════════ */
DECLARE @f TABLE (col_name sysname, data_type nvarchar(40), place varchar(60), seq int, width int);
INSERT INTO @f (col_name, data_type, place, seq, width) VALUES
 (N'单据日期',         N'日期', N'query,detail',  10, 110),
 (N'检验数据记录单号', N'文本', N'query,detail',  20, 170),
 (N'物料名称',         N'文本', N'query,detail',  30, 200),
 (N'物料编码',         N'文本', N'query,detail',  40, 140),
 (N'主批次',           N'文本', N'query,detail',  50, 130),
 (N'物料批次',         N'文本', N'detail',        60, 130),
 (N'检验日期',         N'日期', N'query,detail',  70, 110),
 (N'送检数量',         N'小数', N'detail',        80, 100),
 (N'合格数量',         N'小数', N'detail',        90, 100),
 (N'不合格数量',       N'小数', N'detail',       100, 100),
 (N'检验人',           N'文本', N'detail',       110, 100),
 (N'检验结论',         N'文本', N'detail',       120, 160),
 (N'检验状态',         N'文本', N'query,detail', 130, 110),
 (N'是否合格',         N'文本', N'query,detail', 140,  90),
 (N'入库单号',         N'文本', N'detail',       150, 160),
 (N'不合格品处理单号', N'文本', N'detail',       160, 160),
 (N'来源单号',         N'文本', N'detail',       170, 160),
 (N'备注',             N'文本', N'detail',       180, 240);

INSERT INTO yj_field (panel_code, col_name, label, data_type, dict_sql, ref_panel, ref_field, display_field,
                      place, seq, width, editable, required, hidden, visible)
SELECT N'QC_SELF_CATALOG', x.col_name, x.col_name, x.data_type, NULL, NULL, NULL, NULL,
       x.place, x.seq, x.width, 0, 0, 0, 1
  FROM @f x
 WHERE NOT EXISTS (SELECT 1 FROM yj_field f
                    WHERE f.panel_code = N'QC_SELF_CATALOG' AND f.col_name = x.col_name AND f.place = x.place);
PRINT N'[字段] QC_SELF_CATALOG 已登记 ' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行';
GO

/* ═════════ D. 授权(照 QC_SELF_INSP_REC 的角色,只读) ═════════ */
IF OBJECT_ID(N'dbo.v_qc_self_catalog', N'V') IS NOT NULL
   AND EXISTS (SELECT 1 FROM yj_panel WHERE panel_code = N'QC_SELF_CATALOG')
   AND EXISTS (SELECT 1 FROM yj_role_panel WHERE panel_code = N'QC_SELF_INSP_REC')
INSERT INTO yj_role_panel (role_id, panel_code, can_approve, perms)
SELECT r.role_id, N'QC_SELF_CATALOG', N'N', N'view,query,export,print'
  FROM yj_role_panel r
 WHERE r.panel_code = N'QC_SELF_INSP_REC'
   AND NOT EXISTS (SELECT 1 FROM yj_role_panel x
                    WHERE x.panel_code = N'QC_SELF_CATALOG' AND x.role_id = r.role_id);
PRINT N'[授权] QC_SELF_CATALOG 新增 ' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 个角色(只读)';
GO

/* ═════════ E. 多语言(面板名 10 locale) ═════════ */
DECLARE @t TABLE (scope varchar(20), ref_key nvarchar(120), locale varchar(10), text nvarchar(400));
INSERT INTO @t (scope, ref_key, locale, text) VALUES
 ('panel', N'待检验目录（自制）', 'en',    N'In-house Pending Inspection List'),
 ('panel', N'待检验目录（自制）', 'zh-TW', N'待檢驗目錄（自製）'),
 ('panel', N'待检验目录（自制）', 'ja',    N'検査待ち一覧（自社）'),
 ('panel', N'待检验目录（自制）', 'ko',    N'검사 대기 목록(자체)'),
 ('panel', N'待检验目录（自制）', 'es',    N'Lista de inspección pendiente (propio)'),
 ('panel', N'待检验目录（自制）', 'fr',    N'Liste des contrôles en attente (interne)'),
 ('panel', N'待检验目录（自制）', 'de',    N'Liste offener Prüfungen (Eigenmaterial)'),
 ('panel', N'待检验目录（自制）', 'ru',    N'Список ожидающих контроля (собственное)'),
 ('panel', N'待检验目录（自制）', 'vi',    N'Danh sách chờ kiểm tra (tự sản xuất)'),
 ('panel', N'待检验目录（自制）', 'th',    N'รายการรอตรวจสอบ (ผลิตเอง)');
INSERT INTO yj_translation (scope, ref_key, locale, text, source)
SELECT t.scope, t.ref_key, t.locale, t.text, 'manual'
  FROM @t t
 WHERE NOT EXISTS (SELECT 1 FROM yj_translation x
                    WHERE x.scope = t.scope AND x.ref_key = t.ref_key AND x.locale = t.locale);
PRINT N'[译名] 面板名新增 ' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 条';
GO

/* ═════════ F. 自检(三态) ═════════ */
IF OBJECT_ID(N'dbo.qc_self_insp_rec', N'U') IS NULL
    PRINT N'[SKIP] qc_self_insp_rec 不存在，本脚本未建目录(先跑 migrate-selfmade-insp-rec-20261204.sql)';
ELSE
BEGIN
    IF OBJECT_ID(N'dbo.v_qc_self_catalog', N'V') IS NULL
        RAISERROR(N'[自检] 视图 v_qc_self_catalog 不存在', 16, 1);
    IF NOT EXISTS (SELECT 1 FROM yj_panel WHERE panel_code = N'QC_SELF_CATALOG')
        RAISERROR(N'[自检] 面板 QC_SELF_CATALOG 未登记', 16, 1);
    IF (SELECT COUNT(*) FROM yj_field WHERE panel_code = N'QC_SELF_CATALOG') < 18
        RAISERROR(N'[自检] QC_SELF_CATALOG 字段不足 18 行', 16, 1);
    IF NOT EXISTS (SELECT 1 FROM yj_role_panel WHERE panel_code = N'QC_SELF_CATALOG')
        RAISERROR(N'[自检] QC_SELF_CATALOG 没有任何角色授权', 16, 1);
    IF NOT EXISTS (SELECT 1 FROM yj_translation WHERE scope='panel' AND ref_key=N'待检验目录（自制）' AND locale='en')
        RAISERROR(N'[自检] 面板名缺 en 译名', 16, 1);
    DECLARE @nField int, @nRole int;
    SELECT @nField = COUNT(*) FROM yj_field WHERE panel_code = N'QC_SELF_CATALOG';
    SELECT @nRole = COUNT(*) FROM yj_role_panel WHERE panel_code = N'QC_SELF_CATALOG';
    PRINT N'[PASS] 待检验目录（自制）已就绪:视图 + 面板 + 字段 '
        + CAST(@nField AS nvarchar(10)) + N' 行 + 角色 ' + CAST(@nRole AS nvarchar(10)) + N' + 译名 10';
END
GO
