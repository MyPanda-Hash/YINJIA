/* ============================================================================
 * migrate-qc-insp-skip-audit-20261209.sql —— 来料检验单「跳检审核」+ 明细「不合格率 / 是否全部入库」
 * ----------------------------------------------------------------------------
 * 用户口径(2026-12-09,原文):
 *   ① 「来料检验单加一个跳检审核按钮,可以不输入来料检验的合格数量,直接审核全部到采购入库单里面去。
 *      但是不影响后面的检验记录等,他们可以补检验但是已经不影响下面流程了。为了处理生产加急的问题」
 *   ② 「并且来料检验单加一个不合格率,带到采购入库单那边过去,不合格率不是为了退货,可能只有几个料
 *      不合格没有问题。客户这边不用直接就退,基本上是全部入库的」
 *   追问确认:
 *   · 不合格率 = **明细行自动算**(不合格数量 ÷ 送检数量),并加一个行上的「是否全部入库」:
 *     是 ⇒ 全部入库(合格+不合格 = 入库数量);否 ⇒ 不合格数量照旧走暂收退料单。
 *   · 跳检审核:按送检数量全部入库、**合格数量留空**、不生成暂收退回单。
 *
 * 本脚本负责「库里的那一半」(后端/前端见同提交):
 *   A. qc_insp_detail 加 `不合格率` nvarchar(50) —— 百分比文本(如 '20%'),由后端保存/审核时算;
 *   B. qc_insp_detail 加 `是否全部入库` nvarchar(10) —— 是/否;空 = 否(保持既有分流口径);
 *   C. bl_purchase_in 加 `不合格率` nvarchar(50) —— 检验行随链带入,仓库看得到这批货的不良比例;
 *   D. yj_field 登记:
 *        QC_INSP    明细 `不合格率`     seq=105(紧跟 不合格数量=100),文本 / 只读 / 可见;
 *        QC_INSP    明细 `是否全部入库` seq=106(紧跟不合格率),下拉框 是/否 / 可改 / 可见;
 *        PURCHASE_IN 明细 `不合格率`    seq=155(紧跟 特采=150、在 行号=160 之前),文本 / 只读 / 可见;
 *   E. 历史回填(只填空值,幂等):
 *        检验行 不合格率 ← 不合格数量/送检数量(送检>0);
 *        入库行 不合格率 ← 来源检验行(按 form_flow_link / 外部单据号 + 存货编码 兜底)。
 *   F. 译名:不合格率 / 是否全部入库 两种标签各补 9 语言(en 为硬要求,其余同库内其它字段口径)。
 *   G. 自检:三列在、三行 yj_field 在且可见/只读口径正确;打印现状行数供核对。
 *
 * 为什么 `是否全部入库` 的「空」当「否」:这是**保持既有行为**的默认值 ——
 *   没有不合格数量时两条路结果完全一样(全部入采购入库、不生退料);只有真填了不合格数量,
 *   才需要现场显式勾「是」表示让步全收。跳检审核由后端把整单所有行写成「是」。
 *
 * 幂等:COL_LENGTH / NOT EXISTS / 只填空值 UPDATE;两账套都要跑(HSDZ_MES → HSDZ_MES_TEST)。
 * ========================================================================== */
SET NOCOUNT ON;
PRINT N'== migrate-qc-insp-skip-audit-20261209 ==';

/* ═════════ A. 来料检验明细:不合格率 ═════════ */
IF COL_LENGTH(N'dbo.qc_insp_detail', N'不合格率') IS NULL
BEGIN
    ALTER TABLE dbo.qc_insp_detail ADD [不合格率] nvarchar(50) NULL;
    PRINT N'[加列] qc_insp_detail.不合格率';
END
ELSE PRINT N'[已有] qc_insp_detail.不合格率';
GO

IF NOT EXISTS (SELECT 1 FROM sys.extended_properties ep
               WHERE ep.major_id = OBJECT_ID(N'dbo.qc_insp_detail')
                 AND ep.minor_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.qc_insp_detail'), N'不合格率', 'ColumnId')
                 AND ep.name = N'MS_Description')
    EXEC sp_addextendedproperty N'MS_Description',
        N'不合格率(2026-12-09 用户口径:明细行自动算 = 不合格数量 ÷ 送检数量,百分比文本如 20%;不是为了退货,只作记录并随链带到采购入库单):保存/审核时由 ButtonService 重算,界面只读',
        N'SCHEMA', N'dbo', N'TABLE', N'qc_insp_detail', N'COLUMN', N'不合格率';
ELSE
    EXEC sp_updateextendedproperty N'MS_Description',
        N'不合格率(2026-12-09 用户口径:明细行自动算 = 不合格数量 ÷ 送检数量,百分比文本如 20%;不是为了退货,只作记录并随链带到采购入库单):保存/审核时由 ButtonService 重算,界面只读',
        N'SCHEMA', N'dbo', N'TABLE', N'qc_insp_detail', N'COLUMN', N'不合格率';
GO

/* ═════════ B. 来料检验明细:是否全部入库 ═════════ */
IF COL_LENGTH(N'dbo.qc_insp_detail', N'是否全部入库') IS NULL
BEGIN
    ALTER TABLE dbo.qc_insp_detail ADD [是否全部入库] nvarchar(10) NULL;
    PRINT N'[加列] qc_insp_detail.是否全部入库';
END
ELSE PRINT N'[已有] qc_insp_detail.是否全部入库';
GO

IF NOT EXISTS (SELECT 1 FROM sys.extended_properties ep
               WHERE ep.major_id = OBJECT_ID(N'dbo.qc_insp_detail')
                 AND ep.minor_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.qc_insp_detail'), N'是否全部入库', 'ColumnId')
                 AND ep.name = N'MS_Description')
    EXEC sp_addextendedproperty N'MS_Description',
        N'是否全部入库(2026-12-09 用户口径):是 ⇒ 该行 送检数量 全部进采购入库单(合格+不合格),不生成暂收退回单;否/空 ⇒ 合格数量进采购入库、不合格数量走暂收退料(既有口径)。跳检审核会把整单所有行写成「是」',
        N'SCHEMA', N'dbo', N'TABLE', N'qc_insp_detail', N'COLUMN', N'是否全部入库';
ELSE
    EXEC sp_updateextendedproperty N'MS_Description',
        N'是否全部入库(2026-12-09 用户口径):是 ⇒ 该行 送检数量 全部进采购入库单(合格+不合格),不生成暂收退回单;否/空 ⇒ 合格数量进采购入库、不合格数量走暂收退料(既有口径)。跳检审核会把整单所有行写成「是」',
        N'SCHEMA', N'dbo', N'TABLE', N'qc_insp_detail', N'COLUMN', N'是否全部入库';
GO

/* ═════════ C. 采购入库明细:不合格率(随链带入) ═════════ */
IF COL_LENGTH(N'dbo.bl_purchase_in', N'不合格率') IS NULL
BEGIN
    ALTER TABLE dbo.bl_purchase_in ADD [不合格率] nvarchar(50) NULL;
    PRINT N'[加列] bl_purchase_in.不合格率';
END
ELSE PRINT N'[已有] bl_purchase_in.不合格率';
GO

IF NOT EXISTS (SELECT 1 FROM sys.extended_properties ep
               WHERE ep.major_id = OBJECT_ID(N'dbo.bl_purchase_in')
                 AND ep.minor_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.bl_purchase_in'), N'不合格率', 'ColumnId')
                 AND ep.name = N'MS_Description')
    EXEC sp_addextendedproperty N'MS_Description',
        N'不合格率(2026-12-09 用户口径:由来料检验单明细随链带入,仓库看这批货的不良比例;不参与退货判定):来料检验审核/生单时写,免检直达行为空',
        N'SCHEMA', N'dbo', N'TABLE', N'bl_purchase_in', N'COLUMN', N'不合格率';
ELSE
    EXEC sp_updateextendedproperty N'MS_Description',
        N'不合格率(2026-12-09 用户口径:由来料检验单明细随链带入,仓库看这批货的不良比例;不参与退货判定):来料检验审核/生单时写,免检直达行为空',
        N'SCHEMA', N'dbo', N'TABLE', N'bl_purchase_in', N'COLUMN', N'不合格率';
GO

/* ═════════ D. yj_field 登记(明细各一行) ═════════
   · 不合格率:文本、editable=0(后端算,界面不给改)、visible=1(列表宽表要看);
   · 是否全部入库:下拉框 是/否、editable=1(现场勾)、visible=1。 */
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_INSP' AND label = N'不合格率' AND place = N'detail')
    INSERT INTO yj_field (panel_code, col_name, label, label_en, data_type, dict_sql, ref_panel, ref_field, display_field,
                          place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_INSP', N'不合格率', N'不合格率', N'Defect Rate', N'文本', NULL, NULL, NULL, NULL,
            N'detail', 105, 90, 0, 0, 0, 1);
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_INSP' AND label = N'是否全部入库' AND place = N'detail')
    INSERT INTO yj_field (panel_code, col_name, label, label_en, data_type, dict_sql, ref_panel, ref_field, display_field,
                          place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_INSP', N'是否全部入库', N'是否全部入库', N'Receive All', N'下拉框',
            N'SELECT v FROM (VALUES (N''是''),(N''否'')) AS t(v)', NULL, NULL, NULL,
            N'detail', 106, 110, 1, 0, 0, 1);
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'PURCHASE_IN' AND label = N'不合格率' AND place = N'detail')
    INSERT INTO yj_field (panel_code, col_name, label, label_en, data_type, dict_sql, ref_panel, ref_field, display_field,
                          place, seq, width, editable, required, hidden, visible)
    VALUES (N'PURCHASE_IN', N'不合格率', N'不合格率', N'Defect Rate', N'文本', NULL, NULL, NULL, NULL,
            N'detail', 155, 90, 0, 0, 0, 1);
/* 重复执行时也保证可见/只读口径正确(不覆盖其它列) */
UPDATE yj_field SET visible = 1, hidden = 0, editable = 0, required = 0
 WHERE (panel_code = N'QC_INSP' AND label = N'不合格率' AND place = N'detail')
    OR (panel_code = N'PURCHASE_IN' AND label = N'不合格率' AND place = N'detail');
UPDATE yj_field SET visible = 1, hidden = 0, editable = 1, required = 0
 WHERE panel_code = N'QC_INSP' AND label = N'是否全部入库' AND place = N'detail';
PRINT N'[字段] QC_INSP.不合格率(105) / QC_INSP.是否全部入库(106) / PURCHASE_IN.不合格率(155)';
GO

/* ═════════ E1. 历史回填:检验行不合格率 ═════════
   百分比文本口径与后端 ButtonService.inspNgRateText 完全一致:保留 1 位小数、整数去 '.0'。
   送检数量 ≤ 0 的行不填(算不出,留空)。 */
UPDATE d
   SET d.不合格率 = CASE
           WHEN ROUND(d.不合格数量 / d.送检数量 * 100.0, 1) = ROUND(ROUND(d.不合格数量 / d.送检数量 * 100.0, 1), 0)
               THEN CAST(CAST(ROUND(d.不合格数量 / d.送检数量 * 100.0, 1) AS decimal(9, 0)) AS nvarchar(50)) + N'%'
           ELSE CAST(CAST(ROUND(d.不合格数量 / d.送检数量 * 100.0, 1) AS decimal(9, 1)) AS nvarchar(50)) + N'%'
       END
  FROM dbo.qc_insp_detail d
 WHERE ISNULL(d.asp_cancel, 'N') <> 'Y'
   AND ISNULL(d.不合格率, N'') = N''
   AND ISNULL(d.送检数量, 0) > 0
   AND d.不合格数量 IS NOT NULL;
PRINT N'[回填] qc_insp_detail.不合格率: ' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行';
GO

/* ═════════ E2. 历史回填:入库行不合格率 ← 来源检验行 ═════════
   优先按链路行键(form_flow_link.source_line_key = 检验单号#行id)精确对上;
   老数据没有链路时按「外部单据号 + 存货编码」兜底取该检验单最后一行。 */
UPDATE p
   SET p.不合格率 = src.不合格率
  FROM dbo.bl_purchase_in p
  OUTER APPLY (SELECT TOP 1 d.不合格率
                 FROM dbo.form_flow_link l
                 JOIN dbo.qc_insp_detail d
                   ON l.source_line_key = l.source_form_no + N'#' + CAST(d.id AS nvarchar(20))
                WHERE l.source_panel_code = N'QC_INSP'
                  AND l.target_panel_code = N'PURCHASE_IN'
                  AND l.target_form_no = p.单据编号
                  AND ISNULL(p.asp_cancel, 'N') <> 'Y'
                  AND ISNULL(l.batch_no, N'') = ISNULL(p.批次号, N'')
                ORDER BY d.id DESC) src
 WHERE ISNULL(p.asp_cancel, 'N') <> 'Y'
   AND ISNULL(p.不合格率, N'') = N''
   AND src.不合格率 IS NOT NULL;
PRINT N'[回填] bl_purchase_in.不合格率(链路): ' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行';
GO

UPDATE p
   SET p.不合格率 = src.不合格率
  FROM dbo.bl_purchase_in p
  JOIN dbo.bd_purchase_in b ON b.单据编号 = p.单据编号
  OUTER APPLY (SELECT TOP 1 d.不合格率
                 FROM dbo.qc_insp_detail d
                WHERE d.单据编号 = b.外部单据号
                  AND d.物料编码 = p.存货编码
                  AND ISNULL(d.asp_cancel, 'N') <> 'Y'
                  AND ISNULL(d.不合格率, N'') <> N''
                ORDER BY d.id DESC) src
 WHERE ISNULL(p.asp_cancel, 'N') <> 'Y'
   AND ISNULL(p.不合格率, N'') = N''
   AND src.不合格率 IS NOT NULL;
PRINT N'[回填] bl_purchase_in.不合格率(单号+存货): ' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行';
GO

/* ═════════ F. 译名(9 语言,与库内其它字段同口径) ═════════ */
DECLARE @tr TABLE (locale nvarchar(10), rate nvarchar(120), allin nvarchar(120));
INSERT INTO @tr (locale, rate, allin) VALUES
    (N'en',    N'Defect Rate',              N'Receive All'),
    (N'ja',    N'不良率',                    N'全数入庫'),
    (N'ko',    N'불량률',                    N'전량 입고'),
    (N'de',    N'Fehlerquote',              N'Alles einlagern'),
    (N'fr',    N'Taux de non-conformité',   N'Tout réceptionner'),
    (N'es',    N'Tasa de defectos',         N'Recibir todo'),
    (N'ru',    N'Доля брака',               N'Принять всё'),
    (N'th',    N'อัตราของเสีย',              N'รับเข้าทั้งหมด'),
    (N'vi',    N'Tỷ lệ lỗi',                N'Nhập toàn bộ');

INSERT INTO yj_translation (scope, ref_key, locale, text, source)
SELECT N'field', N'不合格率', t.locale, t.rate, N'manual'
  FROM @tr t
 WHERE NOT EXISTS (SELECT 1 FROM yj_translation x
                    WHERE x.scope = N'field' AND x.ref_key = N'不合格率' AND x.locale = t.locale);

INSERT INTO yj_translation (scope, ref_key, locale, text, source)
SELECT N'field', N'是否全部入库', t.locale, t.allin, N'manual'
  FROM @tr t
 WHERE NOT EXISTS (SELECT 1 FROM yj_translation x
                    WHERE x.scope = N'field' AND x.ref_key = N'是否全部入库' AND x.locale = t.locale);
PRINT N'[译名] 不合格率 / 是否全部入库 各 9 语言';
GO

/* ═════════ G. 自检 + 现状输出 ═════════ */
DECLARE @bad int = 0;
IF COL_LENGTH(N'dbo.qc_insp_detail', N'不合格率') IS NULL SET @bad = @bad + 1;
IF COL_LENGTH(N'dbo.qc_insp_detail', N'是否全部入库') IS NULL SET @bad = @bad + 1;
IF COL_LENGTH(N'dbo.bl_purchase_in', N'不合格率') IS NULL SET @bad = @bad + 1;
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_INSP' AND label = N'不合格率' AND place = N'detail') SET @bad = @bad + 1;
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_INSP' AND label = N'是否全部入库' AND place = N'detail') SET @bad = @bad + 1;
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'PURCHASE_IN' AND label = N'不合格率' AND place = N'detail') SET @bad = @bad + 1;
IF (SELECT COUNT(*) FROM yj_field WHERE panel_code IN (N'QC_INSP', N'PURCHASE_IN') AND label = N'不合格率' AND place = N'detail' AND visible = 1 AND hidden = 0 AND editable = 0) <> 2 SET @bad = @bad + 1;
IF (SELECT COUNT(*) FROM yj_field WHERE panel_code = N'QC_INSP' AND label = N'是否全部入库' AND place = N'detail' AND visible = 1 AND hidden = 0 AND editable = 1) <> 1 SET @bad = @bad + 1;
IF (SELECT COUNT(*) FROM yj_translation WHERE scope = N'field' AND ref_key = N'不合格率') < 9 SET @bad = @bad + 1;
IF (SELECT COUNT(*) FROM yj_translation WHERE scope = N'field' AND ref_key = N'是否全部入库') < 9 SET @bad = @bad + 1;
IF @bad > 0 RAISERROR(N'来料检验「跳检审核 / 不合格率 / 是否全部入库」迁移自检失败(坏项 %d)', 16, 1, @bad);
ELSE PRINT N'[OK] 三列 + 三个明细字段 + 9 语言译名 已就位';
GO

SELECT N'检验明细行数' AS 项, COUNT(*) AS 值 FROM dbo.qc_insp_detail WHERE ISNULL(asp_cancel, 'N') <> 'Y'
UNION ALL
SELECT N'已带不合格率(检验行)', SUM(CASE WHEN ISNULL(不合格率, N'') <> N'' THEN 1 ELSE 0 END)
  FROM dbo.qc_insp_detail WHERE ISNULL(asp_cancel, 'N') <> 'Y'
UNION ALL
SELECT N'是否全部入库=是(检验行)', SUM(CASE WHEN 是否全部入库 = N'是' THEN 1 ELSE 0 END)
  FROM dbo.qc_insp_detail WHERE ISNULL(asp_cancel, 'N') <> 'Y'
UNION ALL
SELECT N'采购入库明细行数', COUNT(*) FROM dbo.bl_purchase_in WHERE ISNULL(asp_cancel, 'N') <> 'Y'
UNION ALL
SELECT N'已带不合格率(入库行)', SUM(CASE WHEN ISNULL(不合格率, N'') <> N'' THEN 1 ELSE 0 END)
  FROM dbo.bl_purchase_in WHERE ISNULL(asp_cancel, 'N') <> 'Y';
SELECT N'字段' AS k, panel_code, col_name, label, place, seq, width, editable, required, visible FROM yj_field
 WHERE (panel_code = N'QC_INSP' OR panel_code = N'PURCHASE_IN') AND label IN (N'不合格率', N'是否全部入库')
 ORDER BY panel_code, seq;
GO
