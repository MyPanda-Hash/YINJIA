/* ============================================================
   2026-11-30 第二轮:把 GD-2026-11-0036 第 1 行的"组装用料"收口到
   《组装物料清单》BOM-2026-11-0005(2 行),并把上一轮"一次生成两张单"
   (LL-2026-11-0027 组装 / LL-2026-11-0028 混料)的台账作废,便于重新扫工单测试。

   为什么:该工单行原本挂着 2026-11-17 建的《临时工单用料》(wo_bom 6 行),
   WorkOrderBomService.ofRow 是"临时工单优先 → 标准BOM兜底"⇒ 领料单出的是那 6 行,
   用户要的"简单两行"没生效。
   目标库:服务器测试账套 HSDZ_MES_TEST(首段硬闸门)。
   幂等:重复执行不重复插入(w_o 用"存在未作废行"判断)。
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
DECLARE @semi nvarchar(200) = N'T042**TB';
DECLARE @mat  nvarchar(200) = N'YJ-XWR-031';
DECLARE @semiName nvarchar(400), @semiSpec nvarchar(400), @semiUnit nvarchar(40);
DECLARE @matName nvarchar(400), @matSpec nvarchar(400), @matUnit nvarchar(40);
DECLARE @n int;

SELECT @semiName = 存货名称, @semiSpec = 规格型号, @semiUnit = 计量单位 FROM dbo.bs_inv WHERE 存货编码 = @semi;
SELECT @matName = 存货名称, @matSpec = 规格型号, @matUnit = 计量单位 FROM dbo.bs_inv WHERE 存货编码 = @mat;

/* ---------- ① 临时工单用料:软删旧的 6 行(保留痕迹,可回滚) ---------- */
UPDATE dbo.wo_bom SET asp_cancel = 'Y', asp_user2 = @user, asp_time2 = GETDATE()
WHERE 工单行id = @rowId AND ISNULL(asp_cancel,'N') <> 'Y';
PRINT N'[临时工单用料] 已软删旧行(保留记录,asp_cancel=Y)';

/* ---------- ② 若该行没有未作废的 wo_bom,则不再补 —— 取数回落到《组装物料清单》 ---------- */
SELECT @n = COUNT(*) FROM dbo.wo_bom WHERE 工单行id = @rowId AND ISNULL(asp_cancel,'N') <> 'Y';
IF @n <> 0 RAISERROR(N'临时工单用料清空失败(仍有 %d 行未作废)', 16, 1, @n);
PRINT N'[取数] 该工单行将回落到《组装物料清单》BOM-2026-11-0005(2 行)';

/* ---------- ③ 上一轮"一次两张"的台账作废(组装 + 混料) ---------- */
UPDATE dbo.wo_pick_doc
SET 状态 = N'已作废', asp_user2 = @user, asp_time2 = GETDATE()
WHERE 工单号 = @woNo AND 工单行号 = @line AND 状态 <> N'已作废';
PRINT N'[台账] 该工单行上一轮生成的领料台账已作废';

/* ---------- 自检 ---------- */
PRINT N'=== 自检 ===';
SELECT 工单号, 工单行号, 领料单号, 领料类型, 状态 FROM dbo.wo_pick_doc WHERE 工单号 = @woNo AND 工单行号 = @line ORDER BY id;
SELECT COUNT(*) AS 临时工单用料未作废行数 FROM dbo.wo_bom WHERE 工单行id = @rowId AND ISNULL(asp_cancel,'N') <> 'Y';
SELECT COUNT(*) AS 组装清单行数 FROM dbo.bs_asm_bom WHERE 单据编号 = N'BOM-2026-11-0005' AND ISNULL(asp_cancel,'N') <> 'Y';
SELECT COUNT(*) AS 混料清单行数 FROM dbo.bs_mix_bom WHERE 单据编号 = N'MIX-2026-11-0003' AND ISNULL(asp_cancel,'N') <> 'Y';
