/* migrate-qc-ship-insp-ng-on-approval-20261130.sql(2026-11-30)
 *
 * 用户口径:
 *   「当前的出货检验（功能）和出货检验（表观）也需要实现能够当前的审批后才产生对应的不合格处理单,
 *     修改当前的实现方式,实现方式模仿当前的检验数据记录产生不合格处理单（来料）的实现模式。」
 *
 * 旧实现(2026-11-20~11-29):
 *   检验结论选成「不合格」的那一刻 -> 前端弹窗 -> POST /api/qc/shipInsp/ng **立即建草稿**。
 *
 * 新实现(2026-11-30 起):
 *   审核 / 审批通过 那一刻,由后端自动生成 QC_BHC / QC_BHCP 草稿;
 *   前端不再在选「不合格」时建单,只在审批完成后显示处理单链接。
 *
 * 本脚本 = 数据库部分:
 *   A. qc_proc_insp_head / qc_asm_insp_head 各加隐藏链路列「不合格品处理单号」;
 *      (供后端回填、前端在「检验结论」旁显示可点链接;不印在纸面)
 *   B. yj_field 登记这两列:place=header / hidden=1 / visible=0 / editable=0;
 *   C. 列中文注明;
 *   D. 自检。
 *
 * 规范:
 *   - 只给既有表加列,列名即中文标签(ADR-0001 数据键永不翻译);
 *   - 字段译名沿用全局「不合格品处理单号」既有译名,脚本内补齐 en/zh-TW 兜底;
 *   - 幂等:加列 IF COL_LENGTH IS NULL、字段/译名 INSERT NOT EXISTS;两账套均执行。
 */
SET NOCOUNT ON;
GO
IF DB_NAME() = N'master' USE HSDZ_MES;
GO

PRINT N'== migrate-qc-ship-insp-ng-on-approval-20261130 ==';
GO

/* ═════════ A. 物理列(隐藏链路列,列名=中文标签) ═════════ */
IF COL_LENGTH(N'dbo.qc_proc_insp_head', N'不合格品处理单号') IS NULL
BEGIN
    ALTER TABLE dbo.qc_proc_insp_head ADD [不合格品处理单号] nvarchar(60) NULL;
    PRINT N'[OK] qc_proc_insp_head.[不合格品处理单号] 已加';
END
ELSE PRINT N'[SKIP] qc_proc_insp_head.[不合格品处理单号] 已存在';
GO
IF COL_LENGTH(N'dbo.qc_asm_insp_head', N'不合格品处理单号') IS NULL
BEGIN
    ALTER TABLE dbo.qc_asm_insp_head ADD [不合格品处理单号] nvarchar(60) NULL;
    PRINT N'[OK] qc_asm_insp_head.[不合格品处理单号] 已加';
END
ELSE PRINT N'[SKIP] qc_asm_insp_head.[不合格品处理单号] 已存在';
GO

/* ═════════ B. 列中文注明 ═════════ */
IF NOT EXISTS (SELECT 1 FROM sys.extended_properties
               WHERE major_id = OBJECT_ID(N'dbo.qc_proc_insp_head')
                 AND minor_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.qc_proc_insp_head'), N'不合格品处理单号', 'ColumnId')
                 AND name = N'MS_Description')
    EXEC sp_addextendedproperty N'MS_Description',
        N'不合格品处理单号:审核/审批通过且总结论=不合格时,后端自动生成的 QC_BHC 单号(隐藏链路列;前端在检验结论旁显示链接);空=未生成/已作废',
        N'SCHEMA', N'dbo', N'TABLE', N'qc_proc_insp_head', N'COLUMN', N'不合格品处理单号';
ELSE
    EXEC sp_updateextendedproperty N'MS_Description',
        N'不合格品处理单号:审核/审批通过且总结论=不合格时,后端自动生成的 QC_BHC 单号(隐藏链路列;前端在检验结论旁显示链接);空=未生成/已作废',
        N'SCHEMA', N'dbo', N'TABLE', N'qc_proc_insp_head', N'COLUMN', N'不合格品处理单号';
GO
IF NOT EXISTS (SELECT 1 FROM sys.extended_properties
               WHERE major_id = OBJECT_ID(N'dbo.qc_asm_insp_head')
                 AND minor_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.qc_asm_insp_head'), N'不合格品处理单号', 'ColumnId')
                 AND name = N'MS_Description')
    EXEC sp_addextendedproperty N'MS_Description',
        N'不合格品处理单号:审核/审批通过且总结论=不合格时,后端自动生成的 QC_BHCP 单号(隐藏链路列;前端在检验结论旁显示链接);空=未生成/已作废',
        N'SCHEMA', N'dbo', N'TABLE', N'qc_asm_insp_head', N'COLUMN', N'不合格品处理单号';
ELSE
    EXEC sp_updateextendedproperty N'MS_Description',
        N'不合格品处理单号:审核/审批通过且总结论=不合格时,后端自动生成的 QC_BHCP 单号(隐藏链路列;前端在检验结论旁显示链接);空=未生成/已作废',
        N'SCHEMA', N'dbo', N'TABLE', N'qc_asm_insp_head', N'COLUMN', N'不合格品处理单号';
GO

/* ═════════ C. yj_field 登记(隐藏:不进通用表单,但随表头下发) ═════════ */
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_PROC_INSP' AND col_name = N'不合格品处理单号')
    INSERT INTO yj_field (panel_code, col_name, label, label_en, data_type, dict_sql, ref_panel, ref_field,
                          display_field, place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_PROC_INSP', N'不合格品处理单号', N'不合格品处理单号', N'Nonconforming Disposal No.',
            N'文本', NULL, NULL, NULL, NULL, N'header', 149, 160, 0, 0, 1, 0);
GO
IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'QC_ASM_INSP' AND col_name = N'不合格品处理单号')
    INSERT INTO yj_field (panel_code, col_name, label, label_en, data_type, dict_sql, ref_panel, ref_field,
                          display_field, place, seq, width, editable, required, hidden, visible)
    VALUES (N'QC_ASM_INSP', N'不合格品处理单号', N'不合格品处理单号', N'Nonconforming Disposal No.',
            N'文本', NULL, NULL, NULL, NULL, N'header', 147, 160, 0, 0, 1, 0);
GO

/* ═════════ D. 字段译名(全局标签已有;缺则补,不覆盖人工校对) ═════════ */
IF NOT EXISTS (SELECT 1 FROM yj_translation WHERE scope = 'field' AND ref_key = N'不合格品处理单号' AND locale = 'en')
    INSERT INTO yj_translation (scope, ref_key, locale, text, source)
    VALUES ('field', N'不合格品处理单号', 'en', N'Nonconforming Disposal No.', 'manual');
GO
IF NOT EXISTS (SELECT 1 FROM yj_translation WHERE scope = 'field' AND ref_key = N'不合格品处理单号' AND locale = 'zh-TW')
    INSERT INTO yj_translation (scope, ref_key, locale, text, source)
    VALUES ('field', N'不合格品处理单号', 'zh-TW', N'不合格品處理單號', 'manual');
GO

/* ═════════ E. 自检(硬闸门) ═════════ */
DECLARE @db sysname = DB_NAME();
IF COL_LENGTH(N'dbo.qc_proc_insp_head', N'不合格品处理单号') IS NOT NULL
   AND COL_LENGTH(N'dbo.qc_asm_insp_head', N'不合格品处理单号') IS NOT NULL
   AND (SELECT COUNT(*) FROM yj_field
        WHERE (panel_code = N'QC_PROC_INSP' AND col_name = N'不合格品处理单号' AND hidden = 1 AND visible = 0)
           OR (panel_code = N'QC_ASM_INSP' AND col_name = N'不合格品处理单号' AND hidden = 1 AND visible = 0)) = 2
   AND (SELECT COUNT(*) FROM yj_translation
        WHERE scope = 'field' AND ref_key = N'不合格品处理单号' AND locale IN ('en', 'zh-TW')) >= 2
    RAISERROR(N'[PASS] %s 出货检验(功能/表观)审批后生成处理单的链路列已就绪', 10, 1, @db);
ELSE
    RAISERROR(N'[FAIL] %s 出货检验处理单链路列自检未通过', 16, 1, @db);
GO
