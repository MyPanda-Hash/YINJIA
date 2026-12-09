/* =====================================================================================
   2026-12-08 组装物料清单:把「子件编码 = 产品编码」误写成成品的半成品行归一为 产品编码**TB

   现场报障(用户截图):「生成工单领料/退料单」选「混料领料」报
      「这一行生成不了混料领料单:组装清单里没有半成品(**TB),或半成品在《混料物料清单》里没有明细。
        工单 GD-2026-12-0001 第 1 行」
   —— 而该产品的《混料物料清单》MIX-2026-12-0004 明明有 4 行。

   根因(只读取证,证据在 tools/archive/_mixpick-semi-code-20261208/q*.sql 的输出):
     · 工单 GD-2026-12-0001 行1 产品 = B-34-04(PP复合A级炭棒/滤芯,成品);
     · 组装物料清单 B-34-04_V0002(来源:组装工艺清单 AP-2026-11-0011)第 1 行
       子件编码写的是 **B-34-04(成品编码)**,名称「烧结炭棒」;
     · 存货档案里半成品是 **B-34-04**TB**(所属类别=半成品、单位「支(成型前)」),成品是 B-34-04;
     · 半成品判定铁律只认编码里的 `**TB`(MobilePickController.SEMI_MARK)⇒ 这一行不被认成半成品
       ⇒ 找不到半成品 ⇒ 不生成混料领料单。
       连带问题:组装领料会把**成品 B-34-04 当子件真领料**(半成品「只显示不领料」的规则失效)。
     · 这是**写法习惯**问题,不止一张单:组装工艺清单 AP-2026-10-0006(C-23-11)、
       AP-2026-10-0016(A-48-41)的「物料清单」也这么写;金蝶引出的 BOM(A-48-41_V0001 /
       C-23-11_V0001)写的都是 `**TB` ⇒ 以 `**TB` 为准。

   本脚本只做**数据层**(只管已经落库的清单):
     UPDATE 组装物料清单:子件编码 = 产品编码 + '**TB',计量单位取该半成品的存货单位;
     条件收得很窄 —— 工序=组装 + 未作废 + 子件编码恰好等于产品编码 + 存货档案里确实有 X**TB
     (没有就不改,不编造编码)。名称/规格**不动**(工艺清单手填的工艺规格不该被存货档案盖掉)。
   代码层同批补了两处:
     · ProcBomArchiveSyncService.syncAsmProc:归档时把这种行归一成 X**TB(否则重新归档又写回去,
       见 normalizeSelfSemiRows);
     · MobilePickController.generateOne:报错分两种原因(没有半成品行 / 半成品没混料清单),
       不再用一句含糊的「或」。

   幂等:重复执行时 UPDATE 影响 0 行(已归一的行不再等于产品编码),末尾三态自检。
   两账套都执行(正式 HSDZ_MES / 测试 HSDZ_MES_TEST;测试账套没有这些产品则 0 行,正常)。
   ===================================================================================== */

SET NOCOUNT ON;
PRINT N'== migrate-asm-bom-semi-code-20261208 ==';
PRINT N'库: ' + DB_NAME();

IF OBJECT_ID(N'dbo.bs_asm_bom', N'U') IS NULL OR OBJECT_ID(N'dbo.bs_inv', N'U') IS NULL
BEGIN
    PRINT N'[SKIP] 本库没有 bs_asm_bom / bs_inv(不是 MES 账套?),跳过';
    RETURN;
END

PRINT N'--- ① 改动前:子件编码 = 产品编码 的行 ---';
SELECT b.单据编号, b.产品编码, b.子件编码, b.子件名称, b.计量单位, b.标准用量
FROM dbo.bs_asm_bom b
WHERE b.工序 = N'组装'
  AND ISNULL(b.asp_cancel, 'N') <> 'Y'
  AND ISNULL(b.产品编码, N'') <> N''
  AND UPPER(ISNULL(b.子件编码, N'')) = UPPER(b.产品编码);

DECLARE @fixed int = 0;

PRINT N'--- ② 归一:改成 产品编码**TB(只改存货档案里确实有半成品的行) ---';
UPDATE b
   SET b.子件编码 = b.产品编码 + N'**TB',
       b.计量单位 = ISNULL(NULLIF(s.计量单位, N''), b.计量单位)
  FROM dbo.bs_asm_bom b
  JOIN dbo.bs_inv s
       ON s.存货编码 = b.产品编码 + N'**TB'
      AND ISNULL(s.asp_cancel, 'N') <> 'Y'
 WHERE b.工序 = N'组装'
   AND ISNULL(b.asp_cancel, 'N') <> 'Y'
   AND ISNULL(b.产品编码, N'') <> N''
   AND UPPER(ISNULL(b.子件编码, N'')) = UPPER(b.产品编码);

SET @fixed = @@ROWCOUNT;
PRINT N'[归一] 改成 X**TB 的行数: ' + CAST(@fixed AS nvarchar(10));
IF @fixed = 0 PRINT N'[跳过] 没有需要归一的半成品行(已执行过,或数据本来就正确)';

PRINT N'--- ③ 改动后:B-34-04 的组装清单(现场这条工单的产品) ---';
SELECT b.单据编号, b.行序, b.子件编码, b.子件名称, b.计量单位, b.标准用量,
       CASE WHEN UPPER(ISNULL(b.子件编码, N'')) LIKE N'%**TB%' THEN N'Y' ELSE N'' END AS 是半成品
FROM dbo.bs_asm_bom b
WHERE b.产品编码 = N'B-34-04' AND b.工序 = N'组装'
  AND ISNULL(b.asp_cancel, 'N') <> 'Y'
ORDER BY ISNULL(b.行序, 999), b.id;

PRINT N'--- ④ 自检:不该再有「子件编码 = 产品编码 且 存货档案有 X**TB」的行 ---';
DECLARE @left int;
SELECT @left = COUNT(*)
FROM dbo.bs_asm_bom b
JOIN dbo.bs_inv s
     ON s.存货编码 = b.产品编码 + N'**TB'
    AND ISNULL(s.asp_cancel, 'N') <> 'Y'
WHERE b.工序 = N'组装'
  AND ISNULL(b.asp_cancel, 'N') <> 'Y'
  AND ISNULL(b.产品编码, N'') <> N''
  AND UPPER(ISNULL(b.子件编码, N'')) = UPPER(b.产品编码);

IF @left > 0
    RAISERROR(N'[FAIL] 仍有 %d 行子件编码等于产品编码(归一没生效)', 16, 1, @left);
ELSE
    PRINT N'[PASS] 自检:残留 0 行';
