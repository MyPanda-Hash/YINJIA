/* ============================================================
   migrate-pu-order-line-remark-20261210.sql — 2026-12-10
   采购订单(PU_ORDER / 供应商副本 SUPPLIER_PU_ORDER)明细补「备注」字段(行备注)

   背景(用户报障 2026-12-10):「我的 mes 系统的明细行没有看到这个行备注字段」。
   取证(tools/archive/_pu-remark-field-20261210/):
     · 物理列 bl_pu_order.[备注] nvarchar(1000) 早已存在且有数据 ——
       存活 9166 行里 3795 行有值(例 YJ-20261119-01 行1~6 =「11/23，送303」),
       来源 = 金蝶采购订单**分录行备注**(deploy/sync-core.mjs mapLines: 备注 = m.comment);
     · 但 yj_field 里 PU_ORDER 的「备注」**只有 place='header' 一行**(且 hidden=1/visible=0)
       ⇒ QueryService.loadOneDoc 只按已注册字段出明细,明细行数据里没有「备注」键,
         界面上既看不到也填不了;
     · 纸面「备注」列却有字,是因为 PuPrintService.print() 直接 SELECT bl_pu_order.[备注]
       (物理列,绕过面板元数据)⇒ 出现「纸上有、界面没有」的错位。

   口径(与 migrate-finish-in-line-remark-20261204.sql 同一套先例):
     · label 与 col_name 同为「备注」;表头那行**保持原样不动**(hidden=1/visible=0),
       head 与 line 是两层数据,不会串;
     · place='detail' ⇒ 明细表格 + 列表页明细列都出现(visible=1, hidden=0);
     · editable=1(可手工补填)、required=0(选填)、data_type=文本、宽 200;
     · seq=150:排在「折扣金额(147)」之后、「预计到货日期(120)/金蝶已入库(51)…」之前
       —— 明细里 5~147 是业务列、960 段是金蝶扩展列(隐藏),150 落在业务列尾部;
     · 供应商采购打印(SUPPLIER_PU_ORDER)是同一张单的副本面板,同批登记,
       否则供应商会话里明细依旧看不到行备注。

   多语言:标签「备注」在 yj_translation 已有 9 种语言(en=Remark 等)⇒ 无需新增;
     本脚本仍用 NOT EXISTS 兜底补 en,防个别账套缺这一条。

   幂等:列存在性 + NOT EXISTS 双守卫;末尾三态自检(两面板各恰好 1 行)。
   **两个账套都要执行**。
   ============================================================ */
SET NOCOUNT ON;
GO

IF DB_NAME() NOT IN (N'HSDZ_MES', N'HSDZ_MES_TEST')
BEGIN
    THROW 51100, N'请显式选择 HSDZ_MES 或 HSDZ_MES_TEST,禁止在其他数据库执行。', 1;
END
GO

IF COL_LENGTH(N'dbo.bl_pu_order', N'备注') IS NULL
BEGIN
    THROW 51101, N'bl_pu_order 缺「备注」列:本脚本只登记面板字段、不建列,请先核对表结构。', 1;
END
GO

/* ---------- ① PU_ORDER:明细「备注」 ---------- */
IF EXISTS (SELECT 1 FROM yj_panel WHERE panel_code = 'PU_ORDER')
   AND NOT EXISTS (SELECT 1 FROM yj_field
                   WHERE panel_code = 'PU_ORDER' AND col_name = N'备注' AND place LIKE '%detail%')
BEGIN
    INSERT INTO yj_field (panel_code, col_name, label, data_type, dict_sql, ref_panel, ref_field,
                          display_field, place, seq, width, editable, required, hidden, alias, visible, label_en)
    VALUES ('PU_ORDER', N'备注', N'备注', N'文本', NULL, NULL, NULL,
            NULL, 'detail', 150, 200, 1, 0, 0, NULL, 1, N'Remark');
END
GO

/* ---------- ② SUPPLIER_PU_ORDER:同一张单的副本面板,同批登记 ---------- */
IF EXISTS (SELECT 1 FROM yj_panel WHERE panel_code = 'SUPPLIER_PU_ORDER')
   AND NOT EXISTS (SELECT 1 FROM yj_field
                   WHERE panel_code = 'SUPPLIER_PU_ORDER' AND col_name = N'备注' AND place LIKE '%detail%')
BEGIN
    INSERT INTO yj_field (panel_code, col_name, label, data_type, dict_sql, ref_panel, ref_field,
                          display_field, place, seq, width, editable, required, hidden, alias, visible, label_en)
    VALUES ('SUPPLIER_PU_ORDER', N'备注', N'备注', N'文本', NULL, NULL, NULL,
            NULL, 'detail', 150, 200, 1, 0, 0, NULL, 1, N'Remark');
END
GO

/* ---------- ③ 译名兜底(备注 en=Remark;已有则跳过) ---------- */
IF NOT EXISTS (SELECT 1 FROM yj_translation WHERE scope = 'field' AND ref_key = N'备注' AND locale = 'en')
    INSERT INTO yj_translation (scope, ref_key, locale, text, source)
    VALUES ('field', N'备注', 'en', N'Remark', 'manual');
GO

/* ---------- ④ 列中文注明(物理列早已存在,只补说明;已有则不覆盖) ---------- */
IF NOT EXISTS (SELECT 1 FROM sys.extended_properties ep
               WHERE ep.major_id = OBJECT_ID(N'dbo.bl_pu_order')
                 AND ep.minor_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.bl_pu_order'), N'备注', 'ColumnId')
                 AND ep.name = N'MS_Description')
    EXEC sp_addextendedproperty N'MS_Description',
        N'行备注(金蝶采购订单分录 comment;纸面「备注」列与明细「备注」格同源)',
        N'SCHEMA', N'dbo', N'TABLE', N'bl_pu_order', N'COLUMN', N'备注';
GO

/* ---------- ⑤ 三态自检:面板不存在=提示跳过;存在但登记不是 1 行=报错;成功=通过 ---------- */
DECLARE @puPanel int = (SELECT COUNT(*) FROM yj_panel WHERE panel_code = N'PU_ORDER');
DECLARE @puField int = (SELECT COUNT(*) FROM yj_field
                        WHERE panel_code = N'PU_ORDER' AND col_name = N'备注' AND place LIKE '%detail%');
IF @puPanel = 0
    PRINT N'[SKIP] 本账套没有 PU_ORDER 面板,跳过明细「备注」自检';
ELSE IF @puField <> 1
BEGIN
    THROW 51102, N'PU_ORDER 明细「备注」登记自检失败(期望 1 行)', 1;
END
ELSE
    PRINT N'[PASS] PU_ORDER 明细「备注」已登记(1 行)';

DECLARE @spPanel int = (SELECT COUNT(*) FROM yj_panel WHERE panel_code = N'SUPPLIER_PU_ORDER');
DECLARE @spField int = (SELECT COUNT(*) FROM yj_field
                        WHERE panel_code = N'SUPPLIER_PU_ORDER' AND col_name = N'备注' AND place LIKE '%detail%');
IF @spPanel = 0
    PRINT N'[SKIP] 本账套没有 SUPPLIER_PU_ORDER 面板,跳过明细「备注」自检';
ELSE IF @spField <> 1
BEGIN
    THROW 51103, N'SUPPLIER_PU_ORDER 明细「备注」登记自检失败(期望 1 行)', 1;
END
ELSE
    PRINT N'[PASS] SUPPLIER_PU_ORDER 明细「备注」已登记(1 行)';
GO
