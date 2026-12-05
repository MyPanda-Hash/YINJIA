/* migrate-selfmade-insp-catalog-doc-20261205.sql(2026-12-05)
 *
 * 用户口径:「帮我查看当前的检验数据记录（自制）和这个（自制）的目录实现……当前的目录实现需要参照当前来料的
 *           目录实现，不允许修改参考的来料检验的目录」⇒ 「实现上面的两个新增页面」。
 *
 * 本脚本 = 第①页「待检验目录（自制）」改成**单据式只读纸张目录**（参照来料 QC_CATALOG）。
 * 第②页「检验数据记录明细表（自制）」见 migrate-selfmade-insp-rec-detail-20261205.sql。
 *
 * 落地:
 *   A. 新建目录头表 qc_self_catalog —— 单单据身份,只有 1 行(单据编号 ZJML-…/单据日期/备注);
 *   B. 改写只读视图 v_qc_self_catalog —— 一行 = 一张仍在检验中的自制记录;
 *      新增 单据编号(标量子查询,doc 面板取数用)/检测物料类别(商品档案 所属类别)/计量单位/asp_cancel;
 *      id 改成记录 id(原 ROW_NUMBER 每次刷新都变,行键不稳);删掉 入库单号/不合格品处理单号(审批后才写,
 *      而审批后行已消失 ⇒ 两列恒空,自相矛盾);
 *   C. yj_panel 改 mode=doc + head_table + singleDoc(隐藏新增,保留单据身份);
 *   D. yj_field 重建:header 3 / 纸张 9 列 / 隐藏 6 列(共 18 行,label=col_name);
 *   E. 授权收口(照 QC_SELF_INSP_REC 的角色,只读);
 *   F. 中文注明(头表 + 视图 + 关键列);
 *   G. 三态自检。
 *
 * 为什么明细仍用视图而不是照来料再建 qc_catalog_detail 式行表:
 *   自制链路没有检验单/暂收单两张单,「完成」天然 = 记录审批通过;视图零同步、零冲突。
 *   来料对象(QC_CATALOG / qc_catalog* / QcCatalogSheet / QcCatalogService)一个字节不动。
 *
 * 幂等:OBJECT_ID / CREATE OR ALTER VIEW / yj_field 先删后插(本面板 2026-12-04 建、无自定义字段) /
 *       授权 NOT EXISTS / 译名 NOT EXISTS / 三态自检。
 * 两账套:HSDZ_MES_TEST(先验证视图当 line_table 的引擎兼容) → HSDZ_MES。
 * ========================================================================== */
SET NOCOUNT ON;
GO
PRINT N'== migrate-selfmade-insp-catalog-doc-20261205 ==';
GO

/* ═════════ A. 目录头表(单单据身份) ═════════ */
IF OBJECT_ID(N'dbo.qc_self_catalog', N'U') IS NULL
CREATE TABLE dbo.qc_self_catalog (
    [id]       int IDENTITY(1,1) NOT NULL CONSTRAINT PK_qc_self_catalog PRIMARY KEY,
    [单据编号] nvarchar(120) NOT NULL,
    [单据日期] nvarchar(40)  NULL,
    [备注]     nvarchar(500) NULL,
    asp_user1  nvarchar(100) NULL,
    asp_time1  datetime2     NULL,
    asp_user2  nvarchar(100) NULL,
    asp_time2  datetime2     NULL,
    asp_cancel char(1)       NULL CONSTRAINT DF_qc_self_catalog_cancel DEFAULT ('N')
);
GO

IF NOT EXISTS (SELECT 1 FROM sys.extended_properties
                WHERE major_id = OBJECT_ID(N'dbo.qc_self_catalog') AND minor_id = 0 AND name = N'MS_Description')
    EXEC sp_addextendedproperty N'MS_Description',
        N'自制物料待检验目录头表(单单据面板:全部待检验的自制检验数据记录进同一张目录单,单据号前缀 ZJML;明细由只读视图 v_qc_self_catalog 实时派生,不自存业务数据)(2026-12-05)',
        N'SCHEMA', N'dbo', N'TABLE', N'qc_self_catalog';
GO

DECLARE @hc TABLE (col sysname, note nvarchar(400));
INSERT INTO @hc (col, note) VALUES
 (N'单据编号', N'单据编号(单单据面板只有一张:ZJML-…;只作单据身份,不参与业务)'),
 (N'单据日期', N'单据日期(目录单建立日期)'),
 (N'备注',     N'备注(只说明「由检验数据记录（自制）自动派生、只读」)');
DECLARE @c0 sysname, @n0 nvarchar(400);
DECLARE cur0 CURSOR LOCAL FAST_FORWARD FOR SELECT col, note FROM @hc;
OPEN cur0; FETCH NEXT FROM cur0 INTO @c0, @n0;
WHILE @@FETCH_STATUS = 0
BEGIN
    IF COL_LENGTH(N'dbo.qc_self_catalog', @c0) IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM sys.extended_properties ep
                        WHERE ep.major_id = OBJECT_ID(N'dbo.qc_self_catalog')
                          AND ep.minor_id = COLUMNPROPERTY(ep.major_id, @c0, 'ColumnId')
                          AND ep.name = N'MS_Description')
        EXEC sp_addextendedproperty N'MS_Description', @n0,
            N'SCHEMA', N'dbo', N'TABLE', N'qc_self_catalog', N'COLUMN', @c0;
    FETCH NEXT FROM cur0 INTO @c0, @n0;
END
CLOSE cur0; DEALLOCATE cur0;
GO

/* ═════════ B. 目录视图(一行 = 一张仍在检验中的自制记录) ═════════ */
IF OBJECT_ID(N'dbo.qc_self_insp_rec', N'U') IS NULL
BEGIN
    PRINT N'[SKIP] qc_self_insp_rec 不存在(请先执行 migrate-selfmade-insp-rec-20261204.sql)';
END
ELSE
BEGIN
    EXEC(N'
CREATE OR ALTER VIEW dbo.v_qc_self_catalog AS
SELECT
    CAST(r.[id] AS bigint) AS [id],                       -- 稳定行键(= qc_self_insp_rec.id)
    (SELECT TOP 1 c.[单据编号] FROM dbo.qc_self_catalog c
      WHERE ISNULL(c.asp_cancel,''N'') <> ''Y'' ORDER BY c.id) AS [单据编号],
    ISNULL(r.[单据日期], N'''')   AS [单据日期],
    ISNULL(r.[单据编号], N'''')   AS [检验数据记录单号],
    ISNULL(i.[所属类别], N'''')   AS [检测物料类别],      -- 同来料:商品档案「所属类别」
    ISNULL(r.[物料名称], N'''')   AS [物料名称],
    ISNULL(r.[物料编码], N'''')   AS [物料编码],
    ISNULL(r.[主批次], N'''')     AS [主批次],
    ISNULL(r.[检验日期], N'''')   AS [检验日期],
    r.[送检数量],
    r.[合格数量],
    r.[不合格数量],
    ISNULL(r.[计量单位], N'''')   AS [计量单位],
    ISNULL(r.[检验人], N'''')     AS [检验人],
    ISNULL(r.[检验结论], N'''')   AS [检验结论],
    N''正在检验中''               AS [检验状态],
    CASE WHEN ISNULL(r.[检验结论], N'''') = N''不合格'' THEN N''否''
         WHEN ISNULL(r.[检验结论], N'''') = N''合格''   THEN N''是''
         ELSE N'''' END           AS [是否合格],
    ISNULL(r.[来源单号], N'''')   AS [来源单号],
    ISNULL(r.[备注], N'''')       AS [备注],
    CAST(''N'' AS char(1))        AS [asp_cancel]         -- 引擎按列存在性判软删
  FROM dbo.qc_self_insp_rec r
  OUTER APPLY (SELECT TOP 1 b.[所属类别] FROM dbo.bs_inv b
                WHERE b.[存货编码] = r.[物料编码] AND ISNULL(b.asp_cancel,''N'') <> ''Y''
                ORDER BY b.id) i
  LEFT JOIN dbo.yj_doc_status s
         ON s.panel_code = N''QC_SELF_INSP_REC'' AND s.doc_no = r.[单据编号]
 WHERE ISNULL(r.asp_cancel, ''N'') <> ''Y''
   AND ISNULL(s.canceled, ''N'') <> ''Y''
   AND ISNULL(s.shr, '''') = ''''                        -- 仍待检验:草稿 / 审批中
');
    PRINT N'[OK] 视图 v_qc_self_catalog 已改写(单据编号/检测物料类别/计量单位/id=记录id)';
END
GO

IF OBJECT_ID(N'dbo.v_qc_self_catalog', N'V') IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM sys.extended_properties
                    WHERE major_id = OBJECT_ID(N'dbo.v_qc_self_catalog') AND minor_id = 0 AND name = N'MS_Description')
    EXEC sp_addextendedproperty N'MS_Description',
        N'待检验目录（自制）只读视图:一行 = 一张仍在检验中的自制检验数据记录(草稿/审批中)，头信息摊平，供 QC_SELF_CATALOG 单据式纸张目录取数；已审核/已作废的不出现(到「检验数据记录（自制）」或「检验数据记录明细表（自制）」查)(2026-12-05)',
        N'SCHEMA', N'dbo', N'VIEW', N'v_qc_self_catalog';
GO

/* ═════════ C. 面板改单据式(doc + singleDoc,隐藏新增,保留单据身份) ═════════ */
IF OBJECT_ID(N'dbo.v_qc_self_catalog', N'V') IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM yj_panel WHERE panel_code = N'QC_SELF_CATALOG')
INSERT INTO yj_panel (panel_code, panel_name, category, mode, line_table, head_table, group_col, pk_col,
                      code_col, prefix, date_col, page_size, detail_key, module_group, panel_name_en, config)
VALUES (N'QC_SELF_CATALOG', N'待检验目录（自制）', N'单据', N'doc', N'v_qc_self_catalog', N'qc_self_catalog',
        N'单据编号', N'id', N'单据编号', NULL, N'单据日期', 20, N'items', N'品质管理',
        N'In-house Pending Inspection List', N'{"singleDoc":true}');

UPDATE yj_panel
   SET panel_name = N'待检验目录（自制）', category = N'单据', mode = N'doc',
       line_table = N'v_qc_self_catalog', head_table = N'qc_self_catalog',
       group_col = N'单据编号', pk_col = N'id', code_col = N'单据编号', prefix = NULL,
       date_col = N'单据日期', page_size = 20, detail_key = N'items', module_group = N'品质管理',
       panel_name_en = N'In-house Pending Inspection List', config = N'{"singleDoc":true}'
 WHERE panel_code = N'QC_SELF_CATALOG'
   AND (ISNULL(panel_name, N'') <> N'待检验目录（自制）' OR ISNULL(category, N'') <> N'单据'
        OR ISNULL(mode, N'') <> N'doc' OR ISNULL(line_table, N'') <> N'v_qc_self_catalog'
        OR ISNULL(head_table, N'') <> N'qc_self_catalog' OR ISNULL(group_col, N'') <> N'单据编号'
        OR ISNULL(code_col, N'') <> N'单据编号' OR prefix IS NOT NULL
        OR ISNULL(date_col, N'') <> N'单据日期' OR ISNULL(page_size, 0) <> 20
        OR ISNULL(config, N'') NOT LIKE N'%singleDoc%');
GO

/* ═════════ D. 字段重建(先删后插;本面板无自定义字段) ═════════
   col_name 必须 = 视图/头表的物理列名;place 含 query/header/detail 即归位。 */
IF OBJECT_ID(N'dbo.v_qc_self_catalog', N'V') IS NOT NULL
BEGIN
    DELETE FROM yj_field WHERE panel_code = N'QC_SELF_CATALOG';

    DECLARE @f TABLE (col_name sysname, data_type nvarchar(40), place varchar(60), seq int, width int,
                      hidden bit, visible bit);
    INSERT INTO @f (col_name, data_type, place, seq, width, hidden, visible) VALUES
     (N'单据编号',         N'文本', N'header',       10, 160, 0, 1),
     (N'单据日期',         N'日期', N'header,query', 20, 120, 0, 1),
     (N'备注',             N'文本', N'header',       30, 240, 0, 1),
     (N'检测物料类别',     N'文本', N'query,detail', 40, 130, 0, 1),
     (N'物料名称',         N'文本', N'query,detail', 50, 200, 0, 1),
     (N'物料编码',         N'文本', N'query,detail', 60, 140, 0, 1),
     (N'主批次',           N'文本', N'query,detail', 70, 120, 0, 1),
     (N'检验数据记录单号', N'文本', N'query,detail', 80, 170, 0, 1),
     (N'是否合格',         N'文本', N'query,detail', 90,  90, 0, 1),
     (N'送检数量',         N'小数', N'detail',      100, 100, 0, 1),
     (N'检验状态',         N'文本', N'detail',      110, 110, 0, 1),
     (N'来源单号',         N'文本', N'detail',      120, 170, 0, 1),
     /* 以下为视图有值、纸张不印的列(隐藏;需要时把 hidden/visible 打开即可) */
     (N'检验日期',         N'日期', N'detail',      130, 110, 1, 0),
     (N'合格数量',         N'小数', N'detail',      140, 100, 1, 0),
     (N'不合格数量',       N'小数', N'detail',      150, 100, 1, 0),
     (N'计量单位',         N'文本', N'detail',      160,  90, 1, 0),
     (N'检验人',           N'文本', N'detail',      170, 100, 1, 0),
     (N'检验结论',         N'文本', N'detail',      180, 160, 1, 0);

    INSERT INTO yj_field (panel_code, col_name, label, data_type, dict_sql, ref_panel, ref_field, display_field,
                          place, seq, width, editable, required, hidden, visible)
    SELECT N'QC_SELF_CATALOG', f.col_name, f.col_name, f.data_type, NULL, NULL, NULL, NULL,
           f.place, f.seq, f.width, 0, 0, f.hidden, f.visible
      FROM @f f;
    PRINT N'[字段] QC_SELF_CATALOG 重建 18 行';
END
GO

/* ═════════ E. 单据身份 + 状态行 + 授权 ═════════ */
IF OBJECT_ID(N'dbo.qc_self_catalog', N'U') IS NOT NULL
BEGIN
    IF NOT EXISTS (SELECT 1 FROM dbo.qc_self_catalog WHERE ISNULL(asp_cancel, 'N') <> 'Y')
        INSERT INTO dbo.qc_self_catalog ([单据编号], [单据日期], [备注], asp_user1, asp_time1)
        VALUES (N'ZJML-2026-12-0001', CONVERT(nvarchar(10), GETDATE(), 23),
                N'自制物料待检验目录（由检验数据记录（自制）自动派生，只读）', N'system', GETDATE());
END
GO

DECLARE @catalogNo nvarchar(120) =
    (SELECT TOP 1 [单据编号] FROM dbo.qc_self_catalog WHERE ISNULL(asp_cancel, 'N') <> 'Y' ORDER BY id);
IF @catalogNo IS NOT NULL
BEGIN
    MERGE yj_doc_status AS t USING (VALUES (N'QC_SELF_CATALOG', @catalogNo)) AS s(panel_code, doc_no)
       ON t.panel_code = s.panel_code AND t.doc_no = s.doc_no
    WHEN NOT MATCHED THEN INSERT (panel_code, doc_no, canceled, saved, update_at)
                          VALUES (s.panel_code, s.doc_no, 'N', 'N', GETDATE());
END
GO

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
/* 幂等收口:权限永远只读 */
UPDATE yj_role_panel SET can_approve = N'N', perms = N'view,query,export,print'
 WHERE panel_code = N'QC_SELF_CATALOG'
   AND (ISNULL(can_approve, N'') <> N'N' OR ISNULL(perms, N'') <> N'view,query,export,print');
GO

/* ═════════ F. 多语言(字段标签全库已有;缺的补 en,幂等) ═════════ */
DECLARE @t TABLE (scope varchar(20), ref_key nvarchar(120), locale varchar(10), text nvarchar(400));
INSERT INTO @t (scope, ref_key, locale, text) VALUES
 ('panel', N'待检验目录（自制）', 'en', N'In-house Pending Inspection List');
INSERT INTO yj_translation (scope, ref_key, locale, text, source)
SELECT t.scope, t.ref_key, t.locale, t.text, 'manual'
  FROM @t t
 WHERE NOT EXISTS (SELECT 1 FROM yj_translation x
                    WHERE x.scope = t.scope AND x.ref_key = t.ref_key AND x.locale = t.locale);
GO

/* ═════════ G. 自检(三态) ═════════ */
IF OBJECT_ID(N'dbo.qc_self_insp_rec', N'U') IS NULL
    PRINT N'[SKIP] qc_self_insp_rec 不存在,本脚本未完成目录改造(先跑 migrate-selfmade-insp-rec-20261204.sql)';
ELSE
BEGIN
    DECLARE @bad int = 0;
    IF OBJECT_ID(N'dbo.qc_self_catalog', N'U') IS NULL SET @bad = @bad + 1;
    IF (SELECT COUNT(*) FROM dbo.qc_self_catalog WHERE ISNULL(asp_cancel, 'N') <> 'Y') <> 1 SET @bad = @bad + 1;
    IF OBJECT_ID(N'dbo.v_qc_self_catalog', N'V') IS NULL SET @bad = @bad + 1;
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.v_qc_self_catalog') AND name = N'单据编号') SET @bad = @bad + 1;
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.v_qc_self_catalog') AND name = N'检测物料类别') SET @bad = @bad + 1;
    IF NOT EXISTS (SELECT 1 FROM yj_panel WHERE panel_code = N'QC_SELF_CATALOG'
                     AND mode = N'doc' AND head_table = N'qc_self_catalog' AND line_table = N'v_qc_self_catalog') SET @bad = @bad + 1;
    IF (SELECT COUNT(*) FROM yj_field WHERE panel_code = N'QC_SELF_CATALOG') <> 18 SET @bad = @bad + 1;
    /* 声明的列必须真实存在(否则一开页就「列名无效」) */
    IF EXISTS (SELECT 1 FROM yj_field f
                WHERE f.panel_code = N'QC_SELF_CATALOG' AND f.place NOT LIKE N'%detail%'
                  AND NOT EXISTS (SELECT 1 FROM sys.columns c
                                   WHERE c.object_id = OBJECT_ID(N'dbo.qc_self_catalog') AND c.name = f.col_name))
        SET @bad = @bad + 1;
    IF EXISTS (SELECT 1 FROM yj_field f
                WHERE f.panel_code = N'QC_SELF_CATALOG' AND f.place LIKE N'%detail%'
                  AND NOT EXISTS (SELECT 1 FROM sys.columns c
                                   WHERE c.object_id = OBJECT_ID(N'dbo.v_qc_self_catalog') AND c.name = f.col_name))
        SET @bad = @bad + 1;
    IF NOT EXISTS (SELECT 1 FROM yj_role_panel WHERE panel_code = N'QC_SELF_CATALOG') SET @bad = @bad + 1;

    IF @bad > 0
        RAISERROR(N'[FAIL] 待检验目录（自制）单据式改造自检失败(坏项 %d)', 16, 1, @bad);
    ELSE
        PRINT N'[PASS] 待检验目录（自制）已改为单据式纸张目录:头表 1 行 + 视图 + 面板 doc/singleDoc + 字段 18 + 授权';
END
GO

/* ── 回滚(仅备注,不执行):
   UPDATE yj_panel SET category=N'报表', mode=N'flat', line_table=N'v_qc_self_catalog', head_table=NULL,
          group_col=NULL, pk_col=N'id', code_col=NULL, date_col=N'检验日期', page_size=100, config=NULL
    WHERE panel_code=N'QC_SELF_CATALOG';
   删 yj_field(QC_SELF_CATALOG) 后重放 migrate-selfmade-insp-catalog-20261204.sql 的字段段;
   DROP TABLE qc_self_catalog; 视图回退到 2026-12-04 版本(重放该脚本)。── */
