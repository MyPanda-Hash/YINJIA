/* ============================================================
   重新准备手机端测试数据(2026-11-30 第二轮,用户口径:
     「重新准备测试的数据,组装bom也只要两个明细,随便修改,服务器上的测试账套」)

   目标库:服务器测试账套 HSDZ_MES_TEST(首段硬闸门)。
   做的事:
     ① 同一产品 T042 原来有两张《组装物料清单》:我们的 BOM-2026-11-0005(2 行)
        和 金蝶导入的 T042_V0002(6 行)。面板按单号倒序,T042_V0002 排在前面 ⇒
        现场点开看到的还是 6 行,误以为"BOM 没改成两个明细"。
        ⇒ 把 T042_V0002 的 6 行**软删**(asp_cancel='Y',数据保留可回滚),
          让 T042 只剩一张 2 行的清单。
     ② 组装/混料两张清单都钉成 **2 行**,并把组装置「默认BOM=是」。
     ③ 该工单行(GD-2026-11-0036 第1行)的台账清空 / 临时工单用料全部作废,
        现场可以从"未开单"重新扫。
   幂等:重复执行不增行、不重复作废。
   ============================================================ */
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;

IF DB_NAME() <> N'HSDZ_MES_TEST'
BEGIN
    RAISERROR(N'本脚本只允许在 HSDZ_MES_TEST 执行', 16, 1);
    RETURN;
END

DECLARE @user nvarchar(100) = N'admin';
DECLARE @woNo nvarchar(100) = N'GD-2026-11-0036';
DECLARE @line int = 1;
DECLARE @rowId bigint = 1244;
DECLARE @prod nvarchar(200) = N'T042';
DECLARE @asmNo nvarchar(100) = N'BOM-2026-11-0005';
DECLARE @mixNo nvarchar(100) = N'MIX-2026-11-0003';
DECLARE @oldAsm nvarchar(100) = N'T042_V0002';
DECLARE @n int;

/* ---------- ① 金蝶导入的那张 6 行组装清单软删(只动 T042 这一张) ---------- */
UPDATE dbo.bs_asm_bom
SET asp_cancel = 'Y', asp_user2 = @user, asp_time2 = GETDATE()
WHERE 单据编号 = @oldAsm AND 产品编码 = @prod AND ISNULL(asp_cancel,'N') <> 'Y';
SELECT @n = @@ROWCOUNT;
PRINT N'[组装清单] 金蝶 ' + @oldAsm + N' 软删 ' + CAST(@n AS nvarchar(10)) + N' 行(保留可回滚)';

/* ---------- ② 我们的 2 行组装清单:确保 2 行且是默认BOM ---------- */
UPDATE dbo.bs_asm_bom
SET 默认BOM = N'是', 状态 = N'启用', asp_user2 = @user, asp_time2 = GETDATE()
WHERE 单据编号 = @asmNo AND ISNULL(asp_cancel,'N') <> 'Y';

SELECT @n = COUNT(*) FROM dbo.bs_asm_bom WHERE 单据编号 = @asmNo AND ISNULL(asp_cancel,'N') <> 'Y';
IF @n <> 2
    RAISERROR(N'组装清单 %s 不是 2 行(实际 %d 行),请先核对', 16, 1, @asmNo, @n);
PRINT N'[组装清单] ' + @asmNo + N' = 2 行,默认BOM=是';

/* 除这两行外,该产品不应再有别的有效组装清单 */
SELECT @n = COUNT(DISTINCT 单据编号) FROM dbo.bs_asm_bom
WHERE 产品编码 = @prod AND 工序 = N'组装' AND ISNULL(asp_cancel,'N') <> 'Y'
  AND NOT EXISTS (SELECT 1 FROM dbo.yj_doc_status s WHERE s.panel_code='ASM_BOM' AND s.doc_no=bs_asm_bom.单据编号 AND s.canceled='Y');
IF @n <> 1 RAISERROR(N'T042 还有 %d 张有效组装清单(应为 1 张)', 16, 1, @n);

/* ---------- ③ 混料清单:2 行 ---------- */
UPDATE dbo.bs_mix_bom
SET 状态 = N'启用', asp_user2 = @user, asp_time2 = GETDATE()
WHERE 单据编号 = @mixNo AND ISNULL(asp_cancel,'N') <> 'Y';
SELECT @n = COUNT(*) FROM dbo.bs_mix_bom WHERE 单据编号 = @mixNo AND ISNULL(asp_cancel,'N') <> 'Y';
IF @n <> 2 RAISERROR(N'混料清单 %s 不是 2 行(实际 %d 行)', 16, 1, @mixNo, @n);
PRINT N'[混料清单] ' + @mixNo + N' = 2 行';

/* ---------- ④ 临时工单用料全部作废(否则它优先于组装清单) ---------- */
UPDATE dbo.wo_bom SET asp_cancel = 'Y', asp_user2 = @user, asp_time2 = GETDATE()
WHERE 工单行id = @rowId AND ISNULL(asp_cancel,'N') <> 'Y';
SELECT @n = COUNT(*) FROM dbo.wo_bom WHERE 工单行id = @rowId AND ISNULL(asp_cancel,'N') <> 'Y';
IF @n <> 0 RAISERROR(N'该工单行还有 %d 行有效临时工单用料', 16, 1, @n);
PRINT N'[临时工单用料] 该工单行已无有效行 ⇒ 组装按《组装物料清单》取数';

/* ---------- ⑤ 该工单行的领料台账/明细清空(回到"未开单") ---------- */
DELETE l FROM dbo.wo_pick_line l
JOIN dbo.wo_pick_doc d ON d.id = l.单头id
WHERE d.工单号 = @woNo AND d.工单行号 = @line;
DELETE FROM dbo.wo_pick_doc WHERE 工单号 = @woNo AND 工单行号 = @line;
PRINT N'[台账] 该工单行台账/明细已清空 ⇒ 现场从"未开单"重扫';

/* ---------- 自检 ---------- */
PRINT N'=== 自检 ===';
SELECT 单据编号, 行序, 子件编码, 子件名称, 计量单位, 标准用量, 默认BOM, 状态
FROM dbo.bs_asm_bom WHERE 产品编码 = @prod AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY 单据编号, 行序;
SELECT 单据编号, 行序, 物料编号, 物料名称, 添加比例, 单支含量g, 烧结类型
FROM dbo.bs_mix_bom WHERE 产品编号 = @prod AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY 单据编号, 行序;
SELECT COUNT(*) AS 该工单行台账 FROM dbo.wo_pick_doc WHERE 工单号 = @woNo AND 工单行号 = @line
  AND 状态 <> N'已作废';
SELECT COUNT(*) AS 有效临时工单用料 FROM dbo.wo_bom WHERE 工单行id = @rowId AND ISNULL(asp_cancel,'N') <> 'Y';
SELECT id, pl_no AS 工单号, pl_xc AS 行号, dm AS 产品, pl_sl AS 排产数量, ja AS 结案
FROM dbo.plang WHERE pl_no = @woNo AND pl_xc = @line AND dm = @prod;
PRINT N'[PASS] 测试数据已重置:组装 2 行 / 混料 2 行 / 工单行未开单';
