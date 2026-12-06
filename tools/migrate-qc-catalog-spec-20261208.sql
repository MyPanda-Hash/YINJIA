/* ============================================================================
 * migrate-qc-catalog-spec-20261208.sql —— 待检验目录(QC_CATALOG)在「物料编码」后面加「规格型号」
 * ----------------------------------------------------------------------------
 * 用户口径(2026-12-08):
 *   「待检验目录在物料编码后面加个规格型号」
 *   截图里纸面列序 = 检测物料类别 / 物料名称 / **物料编码** / 批次号 / 数量 / 检验状态 / 是否合格 /
 *   检验单号 / 检验数据记录单号 ⇒ 新列插在「物料编码」与「批次号」之间(物料层第 4 列,不进
 *   「检验记录目录」分组)。
 *
 * 本脚本负责「库里的那一半」(前端那半见 qcCatalogColumns.js / QcCatalogSheet.vue):
 *   A. qc_catalog_detail 加 `规格型号` nvarchar(200) NULL + 列中文注明;
 *   B. yj_field 登记两行(明细只读列 seq=16 紧跟 物料编码=15;查询位 seq=65 紧跟 物料编码查询=60)
 *      —— 面板是「不可手工编辑」的自动生成面板,故 editable=0、required=0(与其余明细字段一致);
 *   C. 历史回填(只填空值,幂等):检验单明细 qc_insp_detail.规格型号 优先 → 商品档案 bs_inv.规格型号 兜底;
 *   D. 译名:`field / 规格型号` 的 10 语言译名**全局已有**(多条面板共用同一中文标签),
 *      故只做自检、不重复插(AGENTS.md §2.1:「同一中文标签全局共享译名」);
 *   E. 自检:列在、两行 yj_field 在、en 译名在;并打印「目录行数 / 已带规格型号行数」供核对。
 *
 * 口径说明:
 *   · **真源** = 商品档案 bs_inv.规格型号(全局商品主数据);检验单明细上的 规格型号 是生单时
 *     从商品档案带下来、允许人工改的副本 ⇒ 取数优先级「检验单明细 → 商品档案」,
 *     这样检验员在检验单上改过的规格不会被商品档案覆盖(2026-12-02 追加口径同源:以纸面为准)。
 *   · 两边都空 ⇒ 留空(不写空串),纸面显示空白格;库里 46 行目录有 19 行属于这种
 *     (例如 鑫恒(80-250) 商品档案没维护规格型号)。
 *   · 回填**不动** 检验状态/是否合格/挂靠单据等任何其它列。
 *
 * 配套代码(同提交):
 *   · QcCatalogService.syncFromInspection(...) 生单建目录行时写 规格型号(检验单明细 → 商品档案兜底);
 *   · frontend qcCatalogColumns.js 列定义 + QcCatalogSheet.vue 纸面第 4 列。
 *
 * 幂等:IF COL_LENGTH / NOT EXISTS / 只填空值 UPDATE;两账套都要跑(HSDZ_MES → HSDZ_MES_TEST)。
 * ========================================================================== */
SET NOCOUNT ON;
PRINT N'== migrate-qc-catalog-spec-20261208 ==';

/* ═════════ A. 目录行加列 ═════════ */
IF COL_LENGTH(N'dbo.qc_catalog_detail', N'规格型号') IS NULL
BEGIN
    ALTER TABLE dbo.qc_catalog_detail ADD [规格型号] nvarchar(200) NULL;
    PRINT N'[加列] qc_catalog_detail.规格型号';
END
ELSE PRINT N'[已有] qc_catalog_detail.规格型号';
GO

/* 列中文注明(规范要求;幂等:有则更新、无则新建) */
IF NOT EXISTS (SELECT 1 FROM sys.extended_properties ep
               WHERE ep.major_id = OBJECT_ID(N'dbo.qc_catalog_detail')
                 AND ep.minor_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.qc_catalog_detail'), N'规格型号', 'ColumnId')
                 AND ep.name = N'MS_Description')
    EXEC sp_addextendedproperty N'MS_Description',
        N'规格型号(2026-12-08 用户口径:纸面在「物料编码」后面显示):生单时优先取检验单明细 qc_insp_detail.规格型号(检验员可改),为空回落商品档案 bs_inv.规格型号;两边都没维护则留空',
        N'SCHEMA', N'dbo', N'TABLE', N'qc_catalog_detail', N'COLUMN', N'规格型号';
ELSE
    EXEC sp_updateextendedproperty N'MS_Description',
        N'规格型号(2026-12-08 用户口径:纸面在「物料编码」后面显示):生单时优先取检验单明细 qc_insp_detail.规格型号(检验员可改),为空回落商品档案 bs_inv.规格型号;两边都没维护则留空',
        N'SCHEMA', N'dbo', N'TABLE', N'qc_catalog_detail', N'COLUMN', N'规格型号';
GO

/* ═════════ B. yj_field 登记(明细只读列 + 查询位) ═════════
   明细 seq=16:紧跟「物料编码」(15)、在「物料名称」(20)之前 —— 与纸面列序同源;
   查询位 seq=65:紧跟「物料编码」查询位(60)。 */
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_CATALOG' AND col_name = N'规格型号' AND place = N'detail')
    INSERT INTO yj_field (panel_code, col_name, label, label_en, data_type, dict_sql, ref_panel, ref_field, display_field,
                          place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_CATALOG', N'规格型号', N'规格型号', N'Specification', N'文本', NULL, NULL, NULL, NULL,
            N'detail', 16, 120, 0, 0, 0, 1);
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_CATALOG' AND col_name = N'规格型号' AND place = N'query')
    INSERT INTO yj_field (panel_code, col_name, label, label_en, data_type, dict_sql, ref_panel, ref_field, display_field,
                          place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_CATALOG', N'规格型号', N'规格型号', N'Specification', N'文本', NULL, NULL, NULL, NULL,
            N'query', 65, 140, 0, 0, 0, 1);
/* 面板不可手工编辑:明细位一律 editable=0 / required=0(重跑也保证,与 migrate-qc-catalog-auto.sql 同口径) */
UPDATE yj_field SET editable = 0, required = 0
 WHERE panel_code = N'QC_CATALOG' AND col_name = N'规格型号' AND place = N'detail';
PRINT N'[字段] QC_CATALOG.规格型号(detail seq=16 / query seq=65)';
GO

/* ═════════ C. 历史回填(只填空值,幂等) ═════════
   检验单明细按 (检验单号, 物料编码) 取最新一行;商品档案按 存货编码 取第一行。 */
UPDATE c
   SET c.规格型号 = COALESCE(NULLIF(dd.规格型号, N''), NULLIF(v.规格型号, N''))
  FROM dbo.qc_catalog_detail c
  OUTER APPLY (SELECT TOP 1 d.规格型号
                 FROM dbo.qc_insp_detail d
                WHERE d.单据编号 = c.检验单号
                  AND d.物料编码 = c.物料编码
                  AND ISNULL(d.asp_cancel, 'N') <> 'Y'
                ORDER BY d.id DESC) dd
  OUTER APPLY (SELECT TOP 1 b.规格型号
                 FROM dbo.bs_inv b
                WHERE b.存货编码 = c.物料编码
                ORDER BY b.id) v
 WHERE ISNULL(c.asp_cancel, 'N') <> 'Y'
   AND ISNULL(c.规格型号, N'') = N''
   AND COALESCE(NULLIF(dd.规格型号, N''), NULLIF(v.规格型号, N'')) IS NOT NULL;
PRINT N'[回填] qc_catalog_detail.规格型号: ' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 行';
GO

/* ═════════ D. 译名自检(规格型号 的 10 语言译名全局已有,不重复插) ═════════ */
IF NOT EXISTS (SELECT 1 FROM yj_translation WHERE scope = N'field' AND ref_key = N'规格型号' AND locale = N'en')
    INSERT INTO yj_translation (scope, ref_key, locale, text, source)
    VALUES (N'field', N'规格型号', N'en', N'Specification', N'manual');
GO

/* ═════════ E. 自检 + 现状输出 ═════════ */
DECLARE @bad int = 0;
IF COL_LENGTH(N'dbo.qc_catalog_detail', N'规格型号') IS NULL SET @bad = @bad + 1;
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_CATALOG' AND col_name = N'规格型号' AND place = N'detail') SET @bad = @bad + 1;
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_CATALOG' AND col_name = N'规格型号' AND place = N'query') SET @bad = @bad + 1;
IF (SELECT COUNT(*) FROM yj_field WHERE panel_code = N'QC_CATALOG' AND place = N'detail' AND col_name = N'规格型号' AND visible = 1 AND hidden = 0) <> 1 SET @bad = @bad + 1;
IF NOT EXISTS (SELECT 1 FROM yj_translation WHERE scope = N'field' AND ref_key = N'规格型号' AND locale = N'en') SET @bad = @bad + 1;
IF @bad > 0 RAISERROR(N'待检验目录「规格型号」迁移自检失败(坏项 %d)', 16, 1, @bad);
ELSE PRINT N'[OK] 待检验目录 QC_CATALOG 已加「规格型号」(列 + 明细/查询字段 + 回填 + 译名)';
GO

SELECT N'目录行数' AS 项, COUNT(*) AS 值 FROM dbo.qc_catalog_detail WHERE ISNULL(asp_cancel, 'N') <> 'Y'
UNION ALL
SELECT N'已带规格型号', SUM(CASE WHEN ISNULL(规格型号, N'') <> N'' THEN 1 ELSE 0 END)
  FROM dbo.qc_catalog_detail WHERE ISNULL(asp_cancel, 'N') <> 'Y';
SELECT N'字段' AS k, col_name, place, seq, width, editable, required, visible FROM yj_field
 WHERE panel_code = N'QC_CATALOG' AND place = N'detail' ORDER BY seq;
GO
