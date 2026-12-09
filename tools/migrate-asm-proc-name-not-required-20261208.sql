/* ============================================================================
 * migrate-asm-proc-name-not-required-20261208.sql
 * 组装工艺清单(RD_ASM_PROC)：「产品名称」取消必填
 * ----------------------------------------------------------------------------
 * 用户口径(2026-12-08)：「把这个必填去掉」。
 *
 * 问题(与 2026-11-23 产品信息表「产品名称」同一类死结)：
 *   2026-09-20 组装工艺清单按设计重排为 3 页签时，把「产品名称」从纸面撤下
 *   —— tools/migrate-asm-proc-redesign-2026-09-20.sql §4 只把 visible 置 0，
 *   yj_field.required 仍是 1。
 *   而必填校验只跳过 hidden、不跳过 visible
 *   （前端 core/views/PanelxList.vue#validateInlineDraft、后端 ButtonService#requiredEnforced）
 *   ⇒ 保存/提交弹「产品名称不能为空」，纸面上却没有这一格，用户无处可填；
 *     点「去填写」也定位不到（RecordSheetPanels 没有绑定该键的格子，focusFields 静默落空）。
 *   两账套实测：RD_ASM_PROC.产品名称 = header / required=1 / hidden=0 / visible=0，
 *   且是两库唯一一条「required=1 且 visible=0」的表头字段。
 *
 * 处理：只把**表头行** required 置 0；可见性 / 字段 / 历史值一律保留。
 *   · 产品名称仍是「产品编号」参照 RD_PROD_INFO 的 display_field，选产品时照常带回；
 *   · 组装物料清单归档仍从本表头取名称（ProcBomArchiveSyncService），只是不再强制用户填；
 *   · ⚠ 不要改成 hidden=1：hidden 会连带把它从列表列里拿掉（visible 才是"退出编辑面板"）。
 *
 * 幂等：只更新当前 required=1 的行；重复执行 0 行。末尾自检 required=0。
 * 两账套（HSDZ_MES / HSDZ_MES_TEST）都要执行。
 * ========================================================================== */

SET NOCOUNT ON;
PRINT N'=== RD_ASM_PROC.产品名称 取消必填 ===';

IF OBJECT_ID(N'dbo.yj_field', N'U') IS NULL
BEGIN
    RAISERROR(N'yj_field 不存在,跳过', 16, 1);
    RETURN;
END

BEGIN TRANSACTION;

-- 只改**表头行**（同标签可能还有 place='query' 的筛选用行，那行不参与保存校验）
UPDATE yj_field SET required = 0
WHERE panel_code = N'RD_ASM_PROC'
  AND col_name = N'产品名称'
  AND place LIKE N'%header%'
  AND ISNULL(required, 0) = 1;
PRINT N'取消必填(表头行)更新行数: ' + CAST(@@ROWCOUNT AS nvarchar(10));

-- 自检：表头行的 required 必须已是 0
IF EXISTS (SELECT 1 FROM yj_field
           WHERE panel_code = N'RD_ASM_PROC' AND col_name = N'产品名称'
             AND place LIKE N'%header%' AND ISNULL(required, 0) = 1)
BEGIN
    ROLLBACK TRANSACTION;
    RAISERROR(N'[asm-proc-name-not-required] 自检失败：产品名称仍为必填', 16, 1);
END

COMMIT TRANSACTION;
PRINT N'[asm-proc-name-not-required] 自检通过：RD_ASM_PROC.产品名称 不再是必填';
GO
