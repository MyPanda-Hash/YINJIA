/* ============================================================
   migrate-finish-in-line-remark-20261204.sql — 2026-12-04
   产成品入库单(FINISH_IN)明细补「备注」字段(行备注)

   背景(用户口径 2026-12-04):「为当前的表格增加备注字段」。
   物理列 bl_finish_in.[备注] nvarchar(1000) 早已存在,但 yj_field 未登记 ⇒
     ① 明细表格里没有这一格,用户填不了行备注;
     ② 转ERP 的 `comment` 正是读行上的「备注」
        (KingdeePushService: String comment = str(line.get("备注")); e.put("comment", comment)),
        没登记就永远取不到值、永远不会推。
   登记后:明细可填行备注,转ERP 会把它推到金蝶产品入库单分录的 comment
   (沙箱实测 comment 能落库,见 tools/archive/_dump-out/kingdee-save-inv-product-1014.md)。

   口径:
     · label 与 col_name 同为「备注」(与 PURCHASE_IN / RD_ASM_BOM 等既有做法一致);
       表头「备注」(seq 900)保持不动 —— 同一面板表头/明细各一个「备注」库里已有先例
       (RD_ASM_BOM / QC_* 等),head 与 line 是两层数据,不会串;
     · place='detail' ⇒ 明细表格 + 列表页明细列都出现(visible=1, hidden=0);
     · editable=1(可填)、required=0(选填)、data_type=文本、宽 200、seq=130(排在「图号」之后)。
   多语言:标签「备注」在 yj_translation 已有 9 种语言(en=Remark 等)⇒ 无需新增;
     本脚本仍用 NOT EXISTS 兜底补 en,防个别账套缺这一条。
   幂等:列存在性 + NOT EXISTS 双守卫;末尾自检必须恰好 1 行。**两个账套都要执行**。
   ============================================================ */
SET NOCOUNT ON;

IF DB_NAME() NOT IN (N'HSDZ_MES', N'HSDZ_MES_TEST')
BEGIN
    THROW 51000, N'请显式选择 HSDZ_MES 或 HSDZ_MES_TEST,禁止在其他数据库执行。', 1;
END

IF COL_LENGTH(N'dbo.bl_finish_in', N'备注') IS NULL
BEGIN
    THROW 51001, N'bl_finish_in 缺「备注」列:本脚本只登记面板字段、不建列,请先核对表结构。', 1;
END

IF EXISTS (SELECT 1 FROM yj_panel WHERE panel_code = 'FINISH_IN')
   AND NOT EXISTS (SELECT 1 FROM yj_field
                   WHERE panel_code = 'FINISH_IN' AND col_name = N'备注' AND place LIKE '%detail%')
BEGIN
    INSERT INTO yj_field (panel_code, col_name, label, data_type, dict_sql, ref_panel, ref_field,
                          display_field, place, seq, width, editable, required, hidden, alias, visible, label_en)
    VALUES ('FINISH_IN', N'备注', N'备注', N'文本', NULL, NULL, NULL,
            NULL, 'detail', 130, 200, 1, 0, 0, NULL, 1, N'Remark');
END
GO

IF NOT EXISTS (SELECT 1 FROM yj_translation WHERE scope = 'field' AND ref_key = N'备注' AND locale = 'en')
    INSERT INTO yj_translation (scope, ref_key, locale, text, source)
    VALUES ('field', N'备注', 'en', N'Remark', 'manual');
GO

-- 自检:必须恰好 1 行(已存在=幂等跳过;缺失=脚本失败,不记账)
IF (SELECT COUNT(*) FROM yj_field
    WHERE panel_code = 'FINISH_IN' AND col_name = N'备注' AND place LIKE '%detail%') <> 1
BEGIN
    THROW 51002, N'FINISH_IN 明细「备注」登记自检失败(期望 1 行)', 1;
END
GO
