/* migrate-selfmade-insp-rec-detail-20261205.sql(2026-12-05)
 *
 * 用户口径:「这个增加后需要一个数据记录表列表(自制)，同样参照当前的来料检验的列表实现。」
 *   ⇒ 第②页「检验数据记录明细表（自制）」= 一张平表只读报表(一行 = 一条检验数据记录 ZZJY),
 *     与来料「检验数据记录明细表」QC_INSP_REC_DETAIL 同形。
 *     (第①页「待检验目录（自制）」改造见 migrate-selfmade-insp-catalog-doc-20261205.sql)
 *
 * 落地:
 *   A. 只读视图 v_qc_self_insp_rec_detail —— 一行 = 一张 qc_self_insp_rec,把头信息 + 制程记录 +
 *      子批次(聚合)+ 入库单 + 不合格品处理单 摊平;派生 检测物料类别 / 检验状态 / 是否合格 / 单据状态。
 *   B. flat 面板 QC_SELF_INSP_REC_DETAIL(报表,50 行/页,按单据日期倒序,查询区默认收起);
 *   C. yj_field 逐列登记(label = col_name = 视图物理列名);
 *   D. 授权:照 QC_SELF_INSP_REC 的角色集合,只读;
 *   E. 多语言:面板名 10 locale(字段标签全库已有 en,不重复插);
 *   F. 中文注明(视图 + 关键列);
 *   G. 三态自检(含视图列 ↔ yj_field 双向校验)。
 *
 * 兼容级别 100(两账套)→ 不用 STRING_AGG/CONCAT_WS/TRY_CONVERT;子批次聚合用 STUFF + FOR XML PATH。
 * 幂等:CREATE OR ALTER VIEW / NOT EXISTS / 面板幂等 UPDATE / 字段 NOT EXISTS。
 * 两账套:HSDZ_MES_TEST → HSDZ_MES。
 * ========================================================================== */
SET NOCOUNT ON;
GO
PRINT N'== migrate-selfmade-insp-rec-detail-20261205 ==';
GO

/* ═════════ A. 明细表视图 ═════════ */
IF OBJECT_ID(N'dbo.qc_self_insp_rec', N'U') IS NULL
BEGIN
    PRINT N'[SKIP] qc_self_insp_rec 不存在(请先执行 migrate-selfmade-insp-rec-20261204.sql)';
END
ELSE
BEGIN
    EXEC(N'
CREATE OR ALTER VIEW dbo.v_qc_self_insp_rec_detail AS
SELECT
    CAST(r.[id] AS bigint)                                   AS [id],
    ISNULL(r.[单据日期], N'''')                              AS [单据日期],
    ISNULL(r.[单据编号], N'''')                              AS [检验数据记录单号],
    ISNULL(r.[来源单号], N'''')                              AS [来源单号],
    ISNULL(inv.[所属类别], N'''')                            AS [检测物料类别],
    ISNULL(r.[物料编码], N'''')                              AS [物料编码],
    ISNULL(r.[物料名称], N'''')                              AS [物料名称],
    ISNULL(r.[主批次], N'''')                                AS [主批次],
    ISNULL(r.[物料批次], N'''')                              AS [物料批次],
    ISNULL(sb.[子批次], N'''')                               AS [子批次],
    r.[送检数量], r.[合格数量], r.[不合格数量],
    CASE WHEN ISNULL(s.[shr], N'''') = N'''' THEN N''正在检验中''
         ELSE N''已完成检验'' END                            AS [检验状态],
    CASE WHEN ISNULL(r.[检验结论], N'''') = N''不合格'' THEN N''否''
         WHEN ISNULL(r.[检验结论], N'''') = N''合格''   THEN N''是''
         ELSE N'''' END                                      AS [是否合格],
    ISNULL(r.[检验结论], N'''')                              AS [检验结论],
    ISNULL(r.[处理意见], N'''')                              AS [处理意见],
    ISNULL(r.[检验日期], N'''')                              AS [检验日期],
    ISNULL(r.[检验人], N'''')                                AS [检验人],
    CASE WHEN ISNULL(s.[shr], N'''') <> N''''     THEN N''已审核''
         WHEN ISNULL(s.[pending], N'''') = N''Y'' THEN N''审批中''
         ELSE N''草稿'' END                                  AS [单据状态],
    ISNULL(r.[入库单号], N'''')                              AS [入库单号],
    ISNULL(r.[不合格品处理单号], N'''')                      AS [不合格品处理单号],
    ISNULL(r.[备注], N'''')                                  AS [备注],
    CAST(''N'' AS char(1))                                   AS [asp_cancel]
  FROM dbo.qc_self_insp_rec r
  LEFT JOIN dbo.yj_doc_status s
         ON s.panel_code = N''QC_SELF_INSP_REC'' AND s.doc_no = r.[单据编号]
  OUTER APPLY (SELECT TOP 1 b.[所属类别] FROM dbo.bs_inv b
                WHERE b.[存货编码] = r.[物料编码] AND ISNULL(b.asp_cancel,''N'') <> ''Y''
                ORDER BY b.id) inv
  OUTER APPLY (
      SELECT STUFF((SELECT N''、'' + d.[子批次]
                      FROM dbo.rd_selfmade_detail d
                     WHERE d.[单据编号] = r.[来源单号]
                       AND ISNULL(d.asp_cancel,''N'') <> ''Y''
                       AND ISNULL(d.[子批次], N'''') <> N''''
                     ORDER BY d.id
                       FOR XML PATH(''''), TYPE).value(''.'', ''nvarchar(max)''), 1, 1, N'''') AS [子批次]
  ) sb
 WHERE ISNULL(r.asp_cancel, ''N'') <> ''Y''
   AND ISNULL(s.canceled, ''N'') <> ''Y'';
');
    PRINT N'[OK] 视图 v_qc_self_insp_rec_detail 已创建/更新';
END
GO

IF OBJECT_ID(N'dbo.v_qc_self_insp_rec_detail', N'V') IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM sys.extended_properties
                    WHERE major_id = OBJECT_ID(N'dbo.v_qc_self_insp_rec_detail') AND minor_id = 0 AND name = N'MS_Description')
    EXEC sp_addextendedproperty N'MS_Description',
        N'检验数据记录明细表（自制）只读视图(一行=一条检验数据记录 ZZJY;摊平 来源制程记录+子批次/主批次/三数量/检验结论/入库单/不合格品处理单;派生 检测物料类别/检验状态/是否合格/单据状态;供 QC_SELF_INSP_REC_DETAIL 查询/导出,不改任何业务表)(2026-12-05)',
        N'SCHEMA', N'dbo', N'VIEW', N'v_qc_self_insp_rec_detail';
GO

/* ═════════ B. 面板登记(flat 只读报表,50 行一页) ═════════ */
IF OBJECT_ID(N'dbo.v_qc_self_insp_rec_detail', N'V') IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM yj_panel WHERE panel_code = N'QC_SELF_INSP_REC_DETAIL')
INSERT INTO yj_panel (panel_code, panel_name, panel_name_en, category, mode, line_table, head_table, group_col,
                      pk_col, code_col, prefix, date_col, page_size, detail_key, module_group, config)
VALUES (N'QC_SELF_INSP_REC_DETAIL', N'检验数据记录明细表（自制）', N'In-house Inspection Record Details',
        N'报表', N'flat', N'v_qc_self_insp_rec_detail', NULL, NULL, N'id', NULL, NULL,
        N'单据日期', 50, N'items', N'品质管理', N'{"collapseQueryBar":true}');

UPDATE yj_panel
   SET panel_name = N'检验数据记录明细表（自制）', panel_name_en = N'In-house Inspection Record Details',
       category = N'报表', mode = N'flat', line_table = N'v_qc_self_insp_rec_detail', head_table = NULL,
       group_col = NULL, pk_col = N'id', code_col = NULL, prefix = NULL, date_col = N'单据日期',
       page_size = 50, detail_key = N'items', module_group = N'品质管理',
       config = N'{"collapseQueryBar":true}'
 WHERE panel_code = N'QC_SELF_INSP_REC_DETAIL'
   AND (ISNULL(panel_name, N'') <> N'检验数据记录明细表（自制）' OR ISNULL(category, N'') <> N'报表'
        OR ISNULL(mode, N'') <> N'flat' OR ISNULL(line_table, N'') <> N'v_qc_self_insp_rec_detail'
        OR ISNULL(date_col, N'') <> N'单据日期' OR ISNULL(page_size, 0) <> 50
        OR ISNULL(module_group, N'') <> N'品质管理');
GO

/* ═════════ C. 字段登记 ═════════ */
IF OBJECT_ID(N'dbo.v_qc_self_insp_rec_detail', N'V') IS NOT NULL
   AND EXISTS (SELECT 1 FROM yj_panel WHERE panel_code = N'QC_SELF_INSP_REC_DETAIL')
BEGIN
    DECLARE @f TABLE (col_name sysname, data_type nvarchar(40), place varchar(60), seq int, width int,
                      hidden bit, visible bit);
    INSERT INTO @f (col_name, data_type, place, seq, width, hidden, visible) VALUES
     (N'单据日期',         N'日期', N'query,detail',  10, 110, 0, 1),
     (N'检验数据记录单号', N'文本', N'query,detail',  20, 170, 0, 1),
     (N'来源单号',         N'文本', N'query,detail',  30, 170, 0, 1),
     (N'检测物料类别',     N'文本', N'query,detail',  40, 130, 0, 1),
     (N'物料编码',         N'文本', N'query,detail',  50, 140, 0, 1),
     (N'物料名称',         N'文本', N'query,detail',  60, 200, 0, 1),
     (N'主批次',           N'文本', N'query,detail',  70, 120, 0, 1),
     (N'子批次',           N'文本', N'detail',        80, 150, 0, 1),
     (N'送检数量',         N'小数', N'detail',        90, 100, 0, 1),
     (N'合格数量',         N'小数', N'detail',       100, 100, 0, 1),
     (N'不合格数量',       N'小数', N'detail',       110, 100, 0, 1),
     (N'检验状态',         N'文本', N'query,detail', 120, 110, 0, 1),
     (N'是否合格',         N'文本', N'query,detail', 130,  90, 0, 1),
     (N'检验结论',         N'文本', N'detail',       140, 160, 0, 1),
     (N'检验日期',         N'日期', N'query,detail', 150, 110, 0, 1),
     (N'检验人',           N'文本', N'detail',       160, 100, 0, 1),
     (N'单据状态',         N'文本', N'query,detail', 170, 100, 0, 1),
     (N'入库单号',         N'文本', N'query,detail', 180, 170, 0, 1),
     (N'不合格品处理单号', N'文本', N'query,detail', 190, 170, 0, 1),
     (N'备注',             N'文本', N'detail',       200, 240, 0, 1),
     /* 视图有值、列表不展示(需要时打开 hidden/visible 即可) */
     (N'物料批次',         N'文本', N'detail',       210, 130, 1, 0),
     (N'处理意见',         N'文本', N'detail',       220, 200, 1, 0);

    INSERT INTO yj_field (panel_code, col_name, label, data_type, dict_sql, ref_panel, ref_field, display_field,
                          place, seq, width, editable, required, hidden, visible)
    SELECT N'QC_SELF_INSP_REC_DETAIL', f.col_name, f.col_name, f.data_type, NULL, NULL, NULL, NULL,
           f.place, f.seq, f.width, 0, 0, f.hidden, f.visible
      FROM @f f
     WHERE NOT EXISTS (SELECT 1 FROM yj_field x
                        WHERE x.panel_code = N'QC_SELF_INSP_REC_DETAIL' AND x.col_name = f.col_name);
    PRINT N'[字段] QC_SELF_INSP_REC_DETAIL 新增 ' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行';
END
GO

/* ═════════ D. 授权(照 QC_SELF_INSP_REC 的角色集合,只读) ═════════ */
IF OBJECT_ID(N'dbo.v_qc_self_insp_rec_detail', N'V') IS NOT NULL
   AND EXISTS (SELECT 1 FROM yj_panel WHERE panel_code = N'QC_SELF_INSP_REC_DETAIL')
   AND EXISTS (SELECT 1 FROM yj_role_panel WHERE panel_code = N'QC_SELF_INSP_REC')
INSERT INTO yj_role_panel (role_id, panel_code, can_approve, perms)
SELECT r.role_id, N'QC_SELF_INSP_REC_DETAIL', N'N', N'view,query,export,print'
  FROM yj_role_panel r
 WHERE r.panel_code = N'QC_SELF_INSP_REC'
   AND NOT EXISTS (SELECT 1 FROM yj_role_panel x
                    WHERE x.panel_code = N'QC_SELF_INSP_REC_DETAIL' AND x.role_id = r.role_id);
PRINT N'[授权] QC_SELF_INSP_REC_DETAIL 新增 ' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 个角色(只读)';
GO

/* ═════════ E. 多语言(面板名 10 locale) ═════════ */
DECLARE @t TABLE (scope varchar(20), ref_key nvarchar(120), locale varchar(10), text nvarchar(400));
INSERT INTO @t (scope, ref_key, locale, text) VALUES
 ('panel', N'检验数据记录明细表（自制）', 'en',    N'In-house Inspection Record Details'),
 ('panel', N'检验数据记录明细表（自制）', 'zh-TW', N'檢驗資料記錄明細表（自製）'),
 ('panel', N'检验数据记录明细表（自制）', 'ja',    N'検査データ記録明細表（自社）'),
 ('panel', N'检验数据记录明细表（自制）', 'ko',    N'검사 데이터 기록 명세서(자체)'),
 ('panel', N'检验数据记录明细表（自制）', 'es',    N'Detalle de registros de inspección (propio)'),
 ('panel', N'检验数据记录明细表（自制）', 'fr',    N'Détail des enregistrements d''inspection (interne)'),
 ('panel', N'检验数据记录明细表（自制）', 'de',    N'Prüfdatensatz-Details (Eigenmaterial)'),
 ('panel', N'检验数据记录明细表（自制）', 'ru',    N'Детализация записей контроля (собственное)'),
 ('panel', N'检验数据记录明细表（自制）', 'vi',    N'Chi tiết hồ sơ kiểm tra (tự sản xuất)'),
 ('panel', N'检验数据记录明细表（自制）', 'th',    N'รายละเอียดบันทึกข้อมูลการตรวจสอบ (ผลิตเอง)');
INSERT INTO yj_translation (scope, ref_key, locale, text, source)
SELECT t.scope, t.ref_key, t.locale, t.text, 'manual'
  FROM @t t
 WHERE NOT EXISTS (SELECT 1 FROM yj_translation x
                    WHERE x.scope = t.scope AND x.ref_key = t.ref_key AND x.locale = t.locale);
PRINT N'[译名] 面板名新增 ' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 条';
GO

/* ═════════ F. 中文注明(视图关键列) ═════════ */
IF OBJECT_ID(N'dbo.v_qc_self_insp_rec_detail', N'V') IS NOT NULL
BEGIN
    DECLARE @cols TABLE (col sysname, note nvarchar(400));
    INSERT INTO @cols (col, note) VALUES
     (N'检验数据记录单号', N'qc_self_insp_rec.单据编号(ZZJY-…):一行=一条检验数据记录,点它跳到记录面板'),
     (N'来源单号',         N'qc_self_insp_rec.来源单号:生成这张记录的「自制料-制程记录」单号(ZL-…),点它跳制程记录页'),
     (N'子批次',           N'由 rd_selfmade_detail 按来源单号聚合(子批次1、子批次2),兼容级别 100 用 STUFF+FOR XML PATH'),
     (N'检验状态',         N'由 yj_doc_status.shr 派生:空=正在检验中(草稿/审批中),非空=已完成检验'),
     (N'是否合格',         N'由检验结论派生:合格=是 / 不合格=否'),
     (N'单据状态',         N'由审批状态派生:已审核(shr)/审批中(pending)/草稿;只展示,不参与任何闸门'),
     (N'检测物料类别',     N'bs_inv.所属类别(按物料编码),为空留空'),
     (N'入库单号',         N'审批通过后由 ButtonService.selfmadeInspInbound 回填的产成品入库单(FI-…)'),
     (N'不合格品处理单号', N'检验结论=不合格且审批通过后回填的不合格品处理单(自制物料)(BHZ-…)');
    DECLARE @c sysname, @n nvarchar(400);
    DECLARE curc CURSOR LOCAL FAST_FORWARD FOR SELECT col, note FROM @cols;
    OPEN curc; FETCH NEXT FROM curc INTO @c, @n;
    WHILE @@FETCH_STATUS = 0
    BEGIN
        IF NOT EXISTS (SELECT 1 FROM sys.extended_properties
                        WHERE major_id = OBJECT_ID(N'dbo.v_qc_self_insp_rec_detail')
                          AND minor_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.v_qc_self_insp_rec_detail'), @c, 'ColumnId')
                          AND name = N'MS_Description' AND class = 1)
            EXEC sp_addextendedproperty N'MS_Description', @n,
                N'SCHEMA', N'dbo', N'VIEW', N'v_qc_self_insp_rec_detail', N'COLUMN', @c;
        FETCH NEXT FROM curc INTO @c, @n;
    END
    CLOSE curc; DEALLOCATE curc;
END
GO

/* ═════════ G. 自检(三态) ═════════ */
IF OBJECT_ID(N'dbo.qc_self_insp_rec', N'U') IS NULL
    PRINT N'[SKIP] qc_self_insp_rec 不存在,本脚本未建明细表(先跑 migrate-selfmade-insp-rec-20261204.sql)';
ELSE
BEGIN
    DECLARE @bad int = 0;
    IF OBJECT_ID(N'dbo.v_qc_self_insp_rec_detail', N'V') IS NULL SET @bad = @bad + 1;
    IF NOT EXISTS (SELECT 1 FROM yj_panel WHERE panel_code = N'QC_SELF_INSP_REC_DETAIL' AND mode = N'flat' AND page_size = 50) SET @bad = @bad + 1;
    IF (SELECT COUNT(*) FROM yj_field WHERE panel_code = N'QC_SELF_INSP_REC_DETAIL') <> 22 SET @bad = @bad + 1;
    /* 视图每一列(除 id/asp_cancel)都要登记,否则列表少列 */
    IF EXISTS (SELECT c.name FROM sys.columns c
                WHERE c.object_id = OBJECT_ID(N'dbo.v_qc_self_insp_rec_detail')
                  AND c.name NOT IN (N'id', N'asp_cancel')
                  AND NOT EXISTS (SELECT 1 FROM yj_field f
                                   WHERE f.panel_code = N'QC_SELF_INSP_REC_DETAIL' AND f.col_name = c.name))
        SET @bad = @bad + 1;
    /* 登记的字段必须真实存在于视图(否则一开页「列名无效」) */
    IF EXISTS (SELECT f.col_name FROM yj_field f
                WHERE f.panel_code = N'QC_SELF_INSP_REC_DETAIL'
                  AND NOT EXISTS (SELECT 1 FROM sys.columns c
                                   WHERE c.object_id = OBJECT_ID(N'dbo.v_qc_self_insp_rec_detail') AND c.name = f.col_name))
        SET @bad = @bad + 1;
    IF NOT EXISTS (SELECT 1 FROM yj_role_panel WHERE panel_code = N'QC_SELF_INSP_REC_DETAIL') SET @bad = @bad + 1;
    IF NOT EXISTS (SELECT 1 FROM yj_translation WHERE scope = N'panel' AND ref_key = N'检验数据记录明细表（自制）' AND locale = N'en') SET @bad = @bad + 1;

    IF @bad > 0
        RAISERROR(N'[FAIL] 检验数据记录明细表（自制）迁移自检失败(坏项 %d)', 16, 1, @bad);
    ELSE
        PRINT N'[PASS] 检验数据记录明细表（自制）已就绪:视图 + 面板 + 字段 22 行 + 授权 + 译名 10';
END
GO

SELECT (SELECT COUNT(*) FROM v_qc_self_insp_rec_detail) AS 明细行数,
       (SELECT COUNT(*) FROM yj_field WHERE panel_code = N'QC_SELF_INSP_REC_DETAIL') AS 字段数,
       (SELECT COUNT(*) FROM yj_role_panel WHERE panel_code = N'QC_SELF_INSP_REC_DETAIL') AS 授权角色数,
       (SELECT COUNT(*) FROM yj_field WHERE panel_code = N'QC_SELF_CATALOG') AS 目录字段数;
GO

/* ── 回滚(仅备注,不执行):
   DELETE yj_field / yj_role_panel / yj_translation WHERE panel_code = N'QC_SELF_INSP_REC_DETAIL'(译名按 ref_key);
   DELETE yj_panel WHERE panel_code = N'QC_SELF_INSP_REC_DETAIL';
   DROP VIEW v_qc_self_insp_rec_detail; ── */
