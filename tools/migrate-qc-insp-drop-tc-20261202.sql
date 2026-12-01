/* ============================================================================
 * migrate-qc-insp-drop-tc-20261202.sql
 * 来料检验单明细「特采」字段下线(客户口径 2026-12-02)
 * ----------------------------------------------------------------------------
 * 客户口径(原文):
 *   ①「这个来料检验单不需要回填特采按钮,如果特采客户自行填写成合格数量就可以。」
 *   ②「不合格处理单,只是当作客户自己用来作为自己需要的内部流程就行。」
 *
 * ⇒ 让步接收(特采)不再是系统的概念:客户要做让步接收,就把数量填进**合格数量**,
 *   检验单审核时按数量分流:合格数量 → 采购入库单;不合格数量 → 暂收退回单(退料)。
 *   不合格品处理单(来料)降级为**纯内部流程单据**:不再回填特采、不再触发/拦截分流。
 *
 * 本脚本做三件事(全部幂等):
 *   ① 删除 QC_INSP 明细「特采」字段行(yj_field 无行 = 界面/纸面/列表都不再出现该列);
 *   ② 物理列 qc_insp_detail.特采 保留(历史单据留档),列中文注明改成「已停用」;
 *   ③ 自检三态:字段行没了 = PASS;列还在但字段行仍在 = FAIL。
 *
 * 两账套:HSDZ_MES(正式) → HSDZ_MES_TEST(测试) 各执行一遍。
 * ========================================================================== */

SET NOCOUNT ON;
GO

/* ---- ① 下线字段行 ---- */
DECLARE @n int;
SELECT @n = COUNT(*) FROM yj_field WHERE panel_code = N'QC_INSP' AND col_name = N'特采';
IF @n > 0
BEGIN
    DELETE FROM yj_field WHERE panel_code = N'QC_INSP' AND col_name = N'特采';
    PRINT N'[字段] QC_INSP「特采」已下线(删 ' + CAST(@n AS nvarchar) + N' 行)';
END
ELSE
    PRINT N'[字段] QC_INSP「特采」已不在(yj_field 无该行,幂等)';
GO

/* ---- ② 物理列注明改成已停用(列保留留档) ---- */
IF COL_LENGTH('dbo.qc_insp_detail', N'特采') IS NOT NULL
BEGIN
    IF EXISTS (SELECT 1 FROM sys.extended_properties
                WHERE major_id = OBJECT_ID('dbo.qc_insp_detail')
                  AND minor_id = COLUMNPROPERTY(OBJECT_ID('dbo.qc_insp_detail'), N'特采', 'ColumnId')
                  AND name = 'MS_Description')
        EXEC sp_updateextendedproperty N'MS_Description',
             N'特采(已停用 2026-12-02 起):让步接收不再由系统判定 —— 客户直接把数量填进「合格数量」即可,检验单审核按数量分流入库;本列仅留档历史数据,新代码不得再读写',
             N'SCHEMA', N'dbo', N'TABLE', N'qc_insp_detail', N'COLUMN', N'特采';
    ELSE
        EXEC sp_addextendedproperty N'MS_Description',
             N'特采(已停用 2026-12-02 起):让步接收由客户直接填合格数量表达;本列仅留档历史数据',
             N'SCHEMA', N'dbo', N'TABLE', N'qc_insp_detail', N'COLUMN', N'特采';
    PRINT N'[列] qc_insp_detail.特采 注明已更新为「已停用」';
END
GO

/* ---- ③ 自检(三态) ---- */
DECLARE @chk nvarchar(400) = N'';
IF EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_INSP' AND col_name = N'特采')
    SET @chk += N'QC_INSP「特采」字段行仍存在; ';
IF COL_LENGTH('dbo.qc_insp_detail', N'特采') IS NULL
    SET @chk += N'物理列 qc_insp_detail.特采 不存在(历史数据留档列被删?请人工核查); ';
IF @chk = N''
    PRINT N'[PASS] migrate-qc-insp-drop-tc-20261202 就位(字段行已下线 / 物理列保留并注明已停用)';
ELSE
    RAISERROR(N'[FAIL] %s', 16, 1, @chk);
GO
