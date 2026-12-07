/* ============================================================================
 * migrate-qc-insp-detail-panels-resync-20261207.sql
 *   出货检验两张明细表(视图 + flat 报表面板)按**当前库真实列**补建
 * ----------------------------------------------------------------------------
 * 背景(2026-12-07):
 *   本机两账套(HSDZ_MES / HSDZ_MES_TEST)的 yj_schema_log 里没有
 *   migrate-qc-insp-detail-panels-20261123.sql / migrate-qc-insp-detail-doclinks-20261123.sql
 *   的记账;实测对象也**确实没落地**(只有旧版 v_qc_proc_insp_detail,没有 asm 视图/两张面板)。
 *   直接重跑 11-23 脚本会在 A2 失败:
 *     「列名 '检验结果' 无效」—— 该脚本按旧分支写,假设 qc_asm_insp_detail 有 [检验结果];
 *     当前库这一列**不存在**(两账套 COL_LENGTH 均 NULL),实测数值在 [实测数值]。
 *
 * 本脚本按当前列重建(幂等):
 *   A. v_qc_proc_insp_detail / v_qc_asm_insp_detail(asm 用 [实测数值],不再引用 [检验结果]);
 *   B. QC_PROC_INSP_DETAIL / QC_ASM_INSP_DETAIL 两个 flat 面板(page_size=100/date_col=单据日期);
 *   C. 18 个明细字段/面板(与 11-23 同列序);
 *   D. 只读授权(照源面板角色集合);
 *   E. 10 语言面板名译名;
 *   F. 隐藏列 [工单行id] + yj_field + 译名(承接 doclinks-20261123);
 *   G. 自检。
 *
 * 旧脚本处理:本脚本落地后,11-23 两条旧脚本的对象已全部满足,随后做**有证据的定向
 *   baseline**(只登记哈希、不重跑),避免它们每次 sync 都卡在 [检验结果]。
 *
 * 幂等:CREATE OR ALTER / IF NOT EXISTS / NOT EXISTS;两账套均执行。
 * ========================================================================== */
SET NOCOUNT ON;
GO
IF DB_NAME() = N'master' USE HSDZ_MES;
GO
PRINT N'== migrate-qc-insp-detail-panels-resync-20261207 ==';
GO

/* ═════════ A. 视图 ═════════ */
CREATE OR ALTER VIEW dbo.v_qc_proc_insp_detail AS
SELECT
    CAST(ROW_NUMBER() OVER (ORDER BY h.[单据日期] DESC, d.id) AS bigint) AS id,
    h.[单据日期],
    h.[单据编号],
    ISNULL(h.[工单号], N'')            AS [工单号],
    ISNULL(h.[工单行号], 0)            AS [工单行号],
    ISNULL(h.[客户名称], N'')          AS [客户名称],
    ISNULL(h.[产品编码], N'')          AS [产品编码],
    ISNULL(h.[产品名称], N'')          AS [产品名称],
    ISNULL(h.[规格型号], N'')          AS [规格型号],
    ISNULL(h.[批次号], N'')            AS [批次号],
    ISNULL(d.[内部批次], N'')          AS [内部批次],
    ISNULL(d.[检验项目], N'')          AS [检验项目],
    ISNULL(d.[检验要求], N'')          AS [检验要求],
    ISNULL(d.[检验方法], N'')          AS [检验方法],
    ISNULL(d.[实测数值], N'')          AS [实测数值],
    ISNULL(d.[结果判断], N'')          AS [结果判断],
    ISNULL(h.[检验员], N'')            AS [检验员],
    h.[检验数量],
    ISNULL(h.[总结论], N'')            AS [总结论],
    /* 隐藏列:生产工单页的定位锚(plang.id)。同号同行号历史上有重号时取最大 id 一行,
       保证本视图仍然「一行 = 一个检验项目×内部批次」,不会因为关联工单把行数放大。 */
    wo.[工单行id]
  FROM dbo.qc_proc_insp_head h
  JOIN dbo.qc_proc_insp_detail d ON d.[单据编号] = h.[单据编号]
  OUTER APPLY (
      SELECT TOP 1 p.id AS [工单行id]
        FROM dbo.plang p
       WHERE p.pl_no = h.[工单号]
         AND p.pl_xc = h.[工单行号]
         AND ISNULL(p.asp_cancel, N'N') <> N'Y'
       ORDER BY p.id DESC
  ) wo
 WHERE ISNULL(h.asp_cancel, 'N') <> 'Y' AND ISNULL(d.asp_cancel, 'N') <> 'Y';
GO

/* asm:录入值列 = [实测数值](当前库真实列);历史分支若真有 [检验结果] 再由动态串兜底 */
DECLARE @asmVal nvarchar(400) = N'ISNULL(d.[实测数值], N'''')';
IF COL_LENGTH(N'dbo.qc_asm_insp_detail', N'检验结果') IS NOT NULL
    SET @asmVal = N'COALESCE(NULLIF(d.[实测数值], N''''), NULLIF(d.[检验结果], N''''), N'''')';
DECLARE @asmSql nvarchar(max) = N'
CREATE OR ALTER VIEW dbo.v_qc_asm_insp_detail AS
SELECT
    CAST(ROW_NUMBER() OVER (ORDER BY h.[单据日期] DESC, d.id) AS bigint) AS id,
    h.[单据日期],
    h.[单据编号],
    ISNULL(h.[工单号], N'''')            AS [工单号],
    ISNULL(h.[工单行号], 0)            AS [工单行号],
    ISNULL(h.[客户名称], N'''')          AS [客户名称],
    ISNULL(h.[产品编码], N'''')          AS [产品编码],
    ISNULL(h.[产品名称], N'''')          AS [产品名称],
    ISNULL(h.[规格型号], N'''')          AS [规格型号],
    ISNULL(h.[批次号], N'''')            AS [批次号],
    ISNULL(d.[内部批次], N'''')          AS [内部批次],
    ISNULL(d.[检验项目], N'''')          AS [检验项目],
    ISNULL(d.[检验要求], N'''')          AS [检验要求],
    ISNULL(d.[检验方法], N'''')          AS [检验方法],
    ' + @asmVal + N' AS [实测数值],
    ISNULL(d.[结果判断], N'''')          AS [结果判断],
    ISNULL(h.[检验员], N'''')            AS [检验员],
    h.[检验数量],
    ISNULL(h.[总结论], N'''')            AS [总结论],
    wo.[工单行id]
  FROM dbo.qc_asm_insp_head h
  JOIN dbo.qc_asm_insp_detail d ON d.[单据编号] = h.[单据编号]
  OUTER APPLY (
      SELECT TOP 1 p.id AS [工单行id]
        FROM dbo.plang p
       WHERE p.pl_no = h.[工单号]
         AND p.pl_xc = h.[工单行号]
         AND ISNULL(p.asp_cancel, N''N'') <> N''Y''
       ORDER BY p.id DESC
  ) wo
 WHERE ISNULL(h.asp_cancel, N''N'') <> N''Y'' AND ISNULL(d.asp_cancel, N''N'') <> N''Y'';';
EXEC sp_executesql @asmSql;
GO
PRINT N'[OK] 两张明细视图已按当前列重建';
GO

/* ═════════ B. 面板登记(flat 报表) ═════════ */
IF NOT EXISTS (SELECT 1 FROM yj_panel WHERE panel_code = N'QC_PROC_INSP_DETAIL')
INSERT INTO yj_panel (panel_code, panel_name, category, mode, line_table, head_table, group_col, pk_col,
                      code_col, prefix, date_col, page_size, detail_key, module_group, panel_name_en)
VALUES (N'QC_PROC_INSP_DETAIL', N'出货检验（功能）明细表', N'报表', N'flat', N'v_qc_proc_insp_detail', NULL, NULL, N'id',
        NULL, NULL, N'单据日期', 100, N'items', N'品质管理', N'Outgoing Inspection (Function) Details');
IF NOT EXISTS (SELECT 1 FROM yj_panel WHERE panel_code = N'QC_ASM_INSP_DETAIL')
INSERT INTO yj_panel (panel_code, panel_name, category, mode, line_table, head_table, group_col, pk_col,
                      code_col, prefix, date_col, page_size, detail_key, module_group, panel_name_en)
VALUES (N'QC_ASM_INSP_DETAIL', N'出货检验（表观）明细表', N'报表', N'flat', N'v_qc_asm_insp_detail', NULL, NULL, N'id',
        NULL, NULL, N'单据日期', 100, N'items', N'品质管理', N'Outgoing Inspection (Appearance) Details');

UPDATE yj_panel
   SET page_size = 100, date_col = N'单据日期', module_group = N'品质管理', category = N'报表', mode = N'flat',
       line_table = N'v_qc_proc_insp_detail', panel_name = N'出货检验（功能）明细表',
       panel_name_en = N'Outgoing Inspection (Function) Details'
 WHERE panel_code = N'QC_PROC_INSP_DETAIL';
UPDATE yj_panel
   SET page_size = 100, date_col = N'单据日期', module_group = N'品质管理', category = N'报表', mode = N'flat',
       line_table = N'v_qc_asm_insp_detail', panel_name = N'出货检验（表观）明细表',
       panel_name_en = N'Outgoing Inspection (Appearance) Details'
 WHERE panel_code = N'QC_ASM_INSP_DETAIL';
GO

/* ═════════ C. 字段登记 ═════════ */
DECLARE @f TABLE (col_name sysname, data_type nvarchar(40), place varchar(60), seq int, width int);
INSERT INTO @f (col_name, data_type, place, seq, width) VALUES
 (N'单据日期',   N'日期', N'query,detail',  10, 110),
 (N'单据编号',   N'文本', N'query,detail',  20, 160),
 (N'工单号',     N'文本', N'query,detail',  30, 150),
 (N'工单行号',   N'整数', N'detail',        40,  85),
 (N'客户名称',   N'文本', N'query,detail',  50, 200),
 (N'产品编码',   N'文本', N'query,detail',  60, 130),
 (N'产品名称',   N'文本', N'query,detail',  70, 200),
 (N'规格型号',   N'文本', N'detail',        80, 160),
 (N'批次号',     N'文本', N'query,detail',  90, 120),
 (N'内部批次',   N'文本', N'query,detail', 100, 120),
 (N'检验项目',   N'文本', N'query,detail', 110, 200),
 (N'检验要求',   N'文本', N'detail',       120, 260),
 (N'检验方法',   N'文本', N'detail',       130, 260),
 (N'实测数值',   N'文本', N'detail',       140, 160),
 (N'结果判断',   N'文本', N'query,detail', 150, 110),
 (N'检验员',     N'文本', N'query,detail', 160, 110),
 (N'检验数量',   N'小数', N'detail',       170, 100),
 (N'总结论',     N'文本', N'query,detail', 180, 110);

INSERT INTO yj_field (panel_code, col_name, label, data_type, place, seq, width, editable, required, hidden, visible)
SELECT N'QC_PROC_INSP_DETAIL', f.col_name, f.col_name, f.data_type, f.place, f.seq, f.width, 0, 0, 0, 1
  FROM @f f
 WHERE NOT EXISTS (SELECT 1 FROM yj_field x WHERE x.panel_code = N'QC_PROC_INSP_DETAIL' AND x.col_name = f.col_name);
INSERT INTO yj_field (panel_code, col_name, label, data_type, place, seq, width, editable, required, hidden, visible)
SELECT N'QC_ASM_INSP_DETAIL', f.col_name, f.col_name, f.data_type, f.place, f.seq, f.width, 0, 0, 0, 1
  FROM @f f
 WHERE NOT EXISTS (SELECT 1 FROM yj_field x WHERE x.panel_code = N'QC_ASM_INSP_DETAIL' AND x.col_name = f.col_name);
GO

/* ═════════ D. 只读授权 ═════════ */
INSERT INTO yj_role_panel (role_id, panel_code, can_approve, perms)
SELECT r.role_id, N'QC_PROC_INSP_DETAIL', N'N', N'view,query,export,print'
  FROM yj_role_panel r
 WHERE r.panel_code = N'QC_PROC_INSP'
   AND NOT EXISTS (SELECT 1 FROM yj_role_panel x WHERE x.panel_code = N'QC_PROC_INSP_DETAIL' AND x.role_id = r.role_id);
INSERT INTO yj_role_panel (role_id, panel_code, can_approve, perms)
SELECT r.role_id, N'QC_ASM_INSP_DETAIL', N'N', N'view,query,export,print'
  FROM yj_role_panel r
 WHERE r.panel_code = N'QC_ASM_INSP'
   AND NOT EXISTS (SELECT 1 FROM yj_role_panel x WHERE x.panel_code = N'QC_ASM_INSP_DETAIL' AND x.role_id = r.role_id);
GO

/* ═════════ E. 面板名译名 ═════════ */
DECLARE @t TABLE (scope varchar(20), ref_key nvarchar(120), locale varchar(10), text nvarchar(400));
INSERT INTO @t (scope, ref_key, locale, text) VALUES
 ('panel', N'出货检验（功能）明细表', 'en', N'Outgoing Inspection (Function) Details'),
 ('panel', N'出货检验（功能）明细表', 'zh-TW', N'出貨檢驗（功能）明細表'),
 ('panel', N'出货检验（功能）明细表', 'ja', N'出荷検査（機能）明細表'),
 ('panel', N'出货检验（功能）明细表', 'ko', N'출하 검사(기능) 명세서'),
 ('panel', N'出货检验（功能）明细表', 'es', N'Detalle de inspección de salida (función)'),
 ('panel', N'出货检验（功能）明细表', 'fr', N'Détail du contrôle de sortie (fonction)'),
 ('panel', N'出货检验（功能）明细表', 'de', N'Ausgangsprüfung (Funktion) Details'),
 ('panel', N'出货检验（功能）明细表', 'ru', N'Детализация выходного контроля (функция)'),
 ('panel', N'出货检验（功能）明细表', 'vi', N'Chi tiết kiểm tra xuất hàng (chức năng)'),
 ('panel', N'出货检验（功能）明细表', 'th', N'รายละเอียดการตรวจสอบขาออก (ฟังก์ชัน)'),
 ('panel', N'出货检验（表观）明细表', 'en', N'Outgoing Inspection (Appearance) Details'),
 ('panel', N'出货检验（表观）明细表', 'zh-TW', N'出貨檢驗（表觀）明細表'),
 ('panel', N'出货检验（表观）明细表', 'ja', N'出荷検査（外観）明細表'),
 ('panel', N'出货检验（表观）明细表', 'ko', N'출하 검사(외관) 명세서'),
 ('panel', N'出货检验（表观）明细表', 'es', N'Detalle de inspección de salida (apariencia)'),
 ('panel', N'出货检验（表观）明细表', 'fr', N'Détail du contrôle de sortie (aspect)'),
 ('panel', N'出货检验（表观）明细表', 'de', N'Ausgangsprüfung (Aussehen) Details'),
 ('panel', N'出货检验（表观）明细表', 'ru', N'Детализация выходного контроля (внешний вид)'),
 ('panel', N'出货检验（表观）明细表', 'vi', N'Chi tiết kiểm tra xuất hàng (ngoại quan)'),
 ('panel', N'出货检验（表观）明细表', 'th', N'รายละเอียดการตรวจสอบขาออก (ลักษณะภายนอก)');
INSERT INTO yj_translation (scope, ref_key, locale, text, source)
SELECT t.scope, t.ref_key, t.locale, t.text, 'manual'
  FROM @t t
 WHERE NOT EXISTS (SELECT 1 FROM yj_translation x
                    WHERE x.scope = t.scope AND x.ref_key = t.ref_key AND x.locale = t.locale);
GO

/* ═════════ F. 隐藏列 [工单行id](承接 doclinks-20261123) ═════════ */
DECLARE @g TABLE (col_name sysname, label_en nvarchar(120), data_type nvarchar(40), place varchar(60),
                  seq int, width int, visible bit, hidden bit);
INSERT INTO @g (col_name, label_en, data_type, place, seq, width, visible, hidden) VALUES
 (N'工单行id', N'Work Order Line ID', N'整数', N'detail', 910, 90, 0, 1);
INSERT INTO yj_field (panel_code, col_name, label, label_en, data_type, dict_sql, ref_panel, ref_field,
                      display_field, place, seq, width, editable, required, hidden, visible)
SELECT N'QC_PROC_INSP_DETAIL', g.col_name, g.col_name, g.label_en, g.data_type, NULL, NULL, NULL,
       NULL, g.place, g.seq, g.width, 0, 0, g.hidden, g.visible
  FROM @g g
 WHERE NOT EXISTS (SELECT 1 FROM yj_field x WHERE x.panel_code = N'QC_PROC_INSP_DETAIL' AND x.col_name = g.col_name);
INSERT INTO yj_field (panel_code, col_name, label, label_en, data_type, dict_sql, ref_panel, ref_field,
                      display_field, place, seq, width, editable, required, hidden, visible)
SELECT N'QC_ASM_INSP_DETAIL', g.col_name, g.col_name, g.label_en, g.data_type, NULL, NULL, NULL,
       NULL, g.place, g.seq, g.width, 0, 0, g.hidden, g.visible
  FROM @g g
 WHERE NOT EXISTS (SELECT 1 FROM yj_field x WHERE x.panel_code = N'QC_ASM_INSP_DETAIL' AND x.col_name = g.col_name);

DECLARE @tr TABLE (scope varchar(20), ref_key nvarchar(120), locale varchar(10), text nvarchar(400));
INSERT INTO @tr (scope, ref_key, locale, text) VALUES
 ('field', N'工单行id', 'en',    N'Work Order Line ID'),
 ('field', N'工单行id', 'zh-TW', N'工單行ID'),
 ('field', N'工单行id', 'ja',    N'作業指示行ID'),
 ('field', N'工单行id', 'ko',    N'작업지시 행 ID'),
 ('field', N'工单行id', 'es',    N'ID de línea de orden de trabajo'),
 ('field', N'工单行id', 'fr',    N'ID de ligne d''ordre de fabrication'),
 ('field', N'工单行id', 'de',    N'Arbeitsauftrag-Zeilen-ID'),
 ('field', N'工单行id', 'ru',    N'ID строки производственного заказа'),
 ('field', N'工单行id', 'vi',    N'ID dòng lệnh sản xuất'),
 ('field', N'工单行id', 'th',    N'ID แถวใบสั่งผลิต');
INSERT INTO yj_translation (scope, ref_key, locale, text, source)
SELECT t.scope, t.ref_key, t.locale, t.text, 'manual'
  FROM @tr t
 WHERE NOT EXISTS (SELECT 1 FROM yj_translation x
                    WHERE x.scope = t.scope AND x.ref_key = t.ref_key AND x.locale = t.locale);
GO

/* ═════════ G. 自检 ═════════ */
DECLARE @bad int = 0;
IF OBJECT_ID(N'dbo.v_qc_proc_insp_detail', N'V') IS NULL SET @bad = @bad + 1;
IF OBJECT_ID(N'dbo.v_qc_asm_insp_detail', N'V') IS NULL SET @bad = @bad + 1;
IF COL_LENGTH(N'dbo.v_qc_proc_insp_detail', N'工单行id') IS NULL SET @bad = @bad + 1;
IF COL_LENGTH(N'dbo.v_qc_asm_insp_detail', N'工单行id') IS NULL SET @bad = @bad + 1;
IF (SELECT COUNT(*) FROM yj_panel WHERE panel_code IN (N'QC_PROC_INSP_DETAIL', N'QC_ASM_INSP_DETAIL')
      AND mode = N'flat' AND page_size = 100) <> 2 SET @bad = @bad + 1;
IF (SELECT COUNT(*) FROM yj_field WHERE panel_code = N'QC_PROC_INSP_DETAIL') < 19 SET @bad = @bad + 1;
IF (SELECT COUNT(*) FROM yj_field WHERE panel_code = N'QC_ASM_INSP_DETAIL') < 19 SET @bad = @bad + 1;
IF (SELECT COUNT(*) FROM yj_field WHERE col_name = N'工单行id' AND visible = 0 AND hidden = 1
      AND panel_code IN (N'QC_PROC_INSP_DETAIL', N'QC_ASM_INSP_DETAIL')) <> 2 SET @bad = @bad + 1;
IF (SELECT COUNT(*) FROM yj_role_panel WHERE panel_code = N'QC_PROC_INSP_DETAIL') = 0 SET @bad = @bad + 1;
IF (SELECT COUNT(*) FROM yj_role_panel WHERE panel_code = N'QC_ASM_INSP_DETAIL') = 0 SET @bad = @bad + 1;
IF (SELECT COUNT(*) FROM yj_translation WHERE scope = 'panel'
      AND ref_key IN (N'出货检验（功能）明细表', N'出货检验（表观）明细表') AND locale = 'en') <> 2 SET @bad = @bad + 1;
IF (SELECT COUNT(*) FROM yj_translation WHERE scope = 'field' AND ref_key = N'工单行id') < 10 SET @bad = @bad + 1;
IF @bad > 0 RAISERROR(N'出货检验明细表补建自检失败(坏项 %d)', 16, 1, @bad);
ELSE PRINT N'[OK] 出货检验两张明细表已就绪(视图/面板/字段/授权/译名/隐藏工单行id)';
GO
