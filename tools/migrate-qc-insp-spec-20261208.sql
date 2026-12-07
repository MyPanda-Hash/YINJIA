/* ============================================================================
 * migrate-qc-insp-spec-20261208.sql —— 来料检验记录 + 不合格品处理单(来料) 加「规格型号」
 * ----------------------------------------------------------------------------
 * 用户口径(2026-12-08,附现场两张截图):
 *   「来料部分新增规格型号,相关的来料检验记录表和对应的不合格品处理单都得加上这个规格。
 *     并帮我看下为什么这个目录存在部分缺少规格型号这个字段的」
 *
 * 背景:待检验目录(QC_CATALOG)已于 migrate-qc-catalog-spec-20261208.sql 在「物料编码」后
 *   加了「规格型号」;本次把同一个规格继续往两张下游单据上带:
 *     · 来料检验记录表(检验数据记录 QC_INSP_REC / YJ-QR-96「检验报告」)—— 抬头加一格;
 *     · 不合格品处理单(来料)(QC_TC_IN / YJ-QR-60)—— 表头加一格,由检验数据记录自动带入。
 *
 * 本脚本负责「库里的那一半」(前端/后端见同提交):
 *   A. qc_insp_rec 加 `规格型号` nvarchar(400) NULL + 列中文注明;
 *   B. qc_tc_in   加 `规格型号` nvarchar(400) NULL + 列中文注明;
 *   C. yj_field 各登记一行表头字段(header):
 *        QC_INSP_REC seq=45(紧跟 物料编码=40、在 物料批次=50 之前,与目录同序);
 *        QC_TC_IN   seq=55(紧跟 产品名称=50、在 总数量=60 之前);
 *      data_type=文本、editable=1、required=0(可改:检验员/品质可以按实物修正;
 *      自动生单时后端会先带入,不要求人工必填);
 *   D. 历史回填(只填空值,幂等):
 *        qc_insp_rec.规格型号 ← 来源检验单明细 qc_insp_detail.规格型号(为空回落 型号)
 *                               → 商品档案 bs_inv.规格型号 兜底;
 *        qc_tc_in.规格型号  ← 检验数据记录 qc_insp_rec.规格型号
 *                               → 检验单明细(按 检验单号 + 产品名称)
 *                               → 商品档案兜底(按单据上的产品名称查不到编码,故只用前两级);
 *   E. 译名自检:`field / 规格型号` 10 语言译名全局已有(多条面板共用),只做自检、不重复插;
 *   F. 自检:两列在、两行 yj_field 在;并打印「记录/处理单行数、已带规格型号行数」供核对。
 *
 * 为什么 qc_insp_rec 不叫「型号」:全链统一口径 = 规格型号(AGENTS §5① label≠物理列名,
 *   但这里 label 与列名同名,和 qc_insp_detail / qc_catalog_detail 一致)。
 *
 * 幂等:COL_LENGTH / NOT EXISTS / 只填空值 UPDATE;两账套都要跑(HSDZ_MES → HSDZ_MES_TEST)。
 * ========================================================================== */
SET NOCOUNT ON;
PRINT N'== migrate-qc-insp-spec-20261208 ==';

/* ═════════ A. 检验数据记录加列 ═════════ */
IF COL_LENGTH(N'dbo.qc_insp_rec', N'规格型号') IS NULL
BEGIN
    ALTER TABLE dbo.qc_insp_rec ADD [规格型号] nvarchar(400) NULL;
    PRINT N'[加列] qc_insp_rec.规格型号';
END
ELSE PRINT N'[已有] qc_insp_rec.规格型号';
GO

IF NOT EXISTS (SELECT 1 FROM sys.extended_properties ep
               WHERE ep.major_id = OBJECT_ID(N'dbo.qc_insp_rec')
                 AND ep.minor_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.qc_insp_rec'), N'规格型号', 'ColumnId')
                 AND ep.name = N'MS_Description')
    EXEC sp_addextendedproperty N'MS_Description',
        N'规格型号(2026-12-08 用户口径:检验报告抬头要显示来料规格):生单时优先取来料检验单明细 qc_insp_detail.规格型号,为空回落 型号 / 商品档案 bs_inv.规格型号;检验员可按实物修改;两边都没维护则留空',
        N'SCHEMA', N'dbo', N'TABLE', N'qc_insp_rec', N'COLUMN', N'规格型号';
ELSE
    EXEC sp_updateextendedproperty N'MS_Description',
        N'规格型号(2026-12-08 用户口径:检验报告抬头要显示来料规格):生单时优先取来料检验单明细 qc_insp_detail.规格型号,为空回落 型号 / 商品档案 bs_inv.规格型号;检验员可按实物修改;两边都没维护则留空',
        N'SCHEMA', N'dbo', N'TABLE', N'qc_insp_rec', N'COLUMN', N'规格型号';
GO

/* ═════════ B. 不合格品处理单(来料)加列 ═════════ */
IF COL_LENGTH(N'dbo.qc_tc_in', N'规格型号') IS NULL
BEGIN
    ALTER TABLE dbo.qc_tc_in ADD [规格型号] nvarchar(400) NULL;
    PRINT N'[加列] qc_tc_in.规格型号';
END
ELSE PRINT N'[已有] qc_tc_in.规格型号';
GO

IF NOT EXISTS (SELECT 1 FROM sys.extended_properties ep
               WHERE ep.major_id = OBJECT_ID(N'dbo.qc_tc_in')
                 AND ep.minor_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.qc_tc_in'), N'规格型号', 'ColumnId')
                 AND ep.name = N'MS_Description')
    EXEC sp_addextendedproperty N'MS_Description',
        N'规格型号(2026-12-08 用户口径:不合格品处理单(来料)表头要显示来料规格):自动生单时取检验数据记录 qc_insp_rec.规格型号,为空回落来源检验单明细/商品档案;可人工修正',
        N'SCHEMA', N'dbo', N'TABLE', N'qc_tc_in', N'COLUMN', N'规格型号';
ELSE
    EXEC sp_updateextendedproperty N'MS_Description',
        N'规格型号(2026-12-08 用户口径:不合格品处理单(来料)表头要显示来料规格):自动生单时取检验数据记录 qc_insp_rec.规格型号,为空回落来源检验单明细/商品档案;可人工修正',
        N'SCHEMA', N'dbo', N'TABLE', N'qc_tc_in', N'COLUMN', N'规格型号';
GO

/* ═════════ C. yj_field 登记(表头各一行) ═════════ */
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_INSP_REC' AND col_name = N'规格型号' AND place = N'header')
    INSERT INTO yj_field (panel_code, col_name, label, label_en, data_type, dict_sql, ref_panel, ref_field, display_field,
                          place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_INSP_REC', N'规格型号', N'规格型号', N'Specification', N'文本', NULL, NULL, NULL, NULL,
            N'header', 45, 180, 1, 0, 0, 1);
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_TC_IN' AND col_name = N'规格型号' AND place = N'header')
    INSERT INTO yj_field (panel_code, col_name, label, label_en, data_type, dict_sql, ref_panel, ref_field, display_field,
                          place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_TC_IN', N'规格型号', N'规格型号', N'Specification', N'文本', NULL, NULL, NULL, NULL,
            N'header', 55, 180, 1, 0, 0, 1);
/* 重复执行时也保证可见、可编辑(不覆盖其它列) */
UPDATE yj_field SET visible = 1, hidden = 0, editable = 1, required = 0
 WHERE (panel_code = N'QC_INSP_REC' AND col_name = N'规格型号' AND place = N'header')
    OR (panel_code = N'QC_TC_IN'  AND col_name = N'规格型号' AND place = N'header');
PRINT N'[字段] QC_INSP_REC.规格型号(header seq=45) / QC_TC_IN.规格型号(header seq=55)';
GO

/* ═════════ D. 历史回填(只填空值,幂等) ═════════
   ① 检验数据记录 ← 来源检验单明细(规格型号优先,型号兜底)→ 商品档案;
   ② 不合格品处理单 ← 检验数据记录 → 来源检验单明细(按 检验单号+产品名称)。 */
UPDATE r
   SET r.规格型号 = COALESCE(NULLIF(dd.规格型号, N''), NULLIF(dd.型号, N''), NULLIF(v.规格型号, N''))
  FROM dbo.qc_insp_rec r
  OUTER APPLY (SELECT TOP 1 d.规格型号, d.型号
                 FROM dbo.qc_insp_detail d
                WHERE d.单据编号 = r.来料检验单号
                  AND ((ISNULL(r.物料编码, N'') <> N'' AND d.物料编码 = r.物料编码)
                       OR (ISNULL(r.物料编码, N'') = N'' AND d.物料名称 = r.物料名称))
                  AND ISNULL(d.asp_cancel, 'N') <> 'Y'
                ORDER BY d.id DESC) dd
  OUTER APPLY (SELECT TOP 1 b.规格型号
                 FROM dbo.bs_inv b
                WHERE b.存货编码 = r.物料编码
                ORDER BY b.id) v
 WHERE ISNULL(r.asp_cancel, 'N') <> 'Y'
   AND ISNULL(r.规格型号, N'') = N''
   AND COALESCE(NULLIF(dd.规格型号, N''), NULLIF(dd.型号, N''), NULLIF(v.规格型号, N'')) IS NOT NULL;
PRINT N'[回填] qc_insp_rec.规格型号: ' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行';
GO

UPDATE t
   SET t.规格型号 = COALESCE(NULLIF(rr.规格型号, N''), NULLIF(dd.规格型号, N''), NULLIF(dd.型号, N''))
  FROM dbo.qc_tc_in t
  OUTER APPLY (SELECT TOP 1 r2.规格型号
                 FROM dbo.qc_insp_rec r2
                WHERE r2.单据编号 = t.检验数据记录单号
                  AND ISNULL(r2.asp_cancel, 'N') <> 'Y') rr
  OUTER APPLY (SELECT TOP 1 d.规格型号, d.型号
                 FROM dbo.qc_insp_detail d
                WHERE d.单据编号 = t.检验单号
                  AND d.物料名称 = t.产品名称
                  AND ISNULL(d.asp_cancel, 'N') <> 'Y'
                ORDER BY d.id DESC) dd
 WHERE ISNULL(t.asp_cancel, 'N') <> 'Y'
   AND ISNULL(t.规格型号, N'') = N''
   AND COALESCE(NULLIF(rr.规格型号, N''), NULLIF(dd.规格型号, N''), NULLIF(dd.型号, N'')) IS NOT NULL;
PRINT N'[回填] qc_tc_in.规格型号: ' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行';
GO

/* ═════════ E. 译名自检(规格型号 的 10 语言译名全局已有,不重复插) ═════════ */
IF NOT EXISTS (SELECT 1 FROM yj_translation WHERE scope = N'field' AND ref_key = N'规格型号' AND locale = N'en')
    INSERT INTO yj_translation (scope, ref_key, locale, text, source)
    VALUES (N'field', N'规格型号', N'en', N'Specification', N'manual');
GO

/* ═════════ F. 自检 + 现状输出 ═════════ */
DECLARE @bad int = 0;
IF COL_LENGTH(N'dbo.qc_insp_rec', N'规格型号') IS NULL SET @bad = @bad + 1;
IF COL_LENGTH(N'dbo.qc_tc_in', N'规格型号') IS NULL SET @bad = @bad + 1;
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_INSP_REC' AND col_name = N'规格型号' AND place = N'header') SET @bad = @bad + 1;
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_TC_IN' AND col_name = N'规格型号' AND place = N'header') SET @bad = @bad + 1;
IF (SELECT COUNT(*) FROM yj_field WHERE panel_code = N'QC_INSP_REC' AND place = N'header' AND col_name = N'规格型号' AND visible = 1 AND hidden = 0 AND editable = 1) <> 1 SET @bad = @bad + 1;
IF (SELECT COUNT(*) FROM yj_field WHERE panel_code = N'QC_TC_IN' AND place = N'header' AND col_name = N'规格型号' AND visible = 1 AND hidden = 0 AND editable = 1) <> 1 SET @bad = @bad + 1;
IF @bad > 0 RAISERROR(N'来料检验记录/不合格品处理单「规格型号」迁移自检失败(坏项 %d)', 16, 1, @bad);
ELSE PRINT N'[OK] QC_INSP_REC / QC_TC_IN 已加「规格型号」(列 + 表头字段 + 回填 + 译名)';
GO

SELECT N'检验数据记录行数' AS 项, COUNT(*) AS 值 FROM dbo.qc_insp_rec WHERE ISNULL(asp_cancel, 'N') <> 'Y'
UNION ALL
SELECT N'检验数据记录已带规格型号', SUM(CASE WHEN ISNULL(规格型号, N'') <> N'' THEN 1 ELSE 0 END)
  FROM dbo.qc_insp_rec WHERE ISNULL(asp_cancel, 'N') <> 'Y'
UNION ALL
SELECT N'不合格品处理单行数', COUNT(*) FROM dbo.qc_tc_in WHERE ISNULL(asp_cancel, 'N') <> 'Y'
UNION ALL
SELECT N'不合格品处理单已带规格型号', SUM(CASE WHEN ISNULL(规格型号, N'') <> N'' THEN 1 ELSE 0 END)
  FROM dbo.qc_tc_in WHERE ISNULL(asp_cancel, 'N') <> 'Y';
SELECT N'字段' AS k, panel_code, col_name, place, seq, width, editable, required, visible FROM yj_field
 WHERE (panel_code = N'QC_INSP_REC' OR panel_code = N'QC_TC_IN') AND col_name = N'规格型号' ORDER BY panel_code, place;
GO
