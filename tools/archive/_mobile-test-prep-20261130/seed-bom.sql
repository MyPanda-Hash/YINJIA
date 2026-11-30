/* ============================================================
   手机端测试预置:工单 GD-2026-11-0007 第 5 行(产品 C-95-13)
     ① 组装物料清单(ASM_BOM) 2 行  ② 混料物料清单(MIX_BOM) 2 行
   目标账套:HSDZ_MES_TEST(首段硬闸门,别的库直接 RAISERROR)
   幂等:按单据编号判存在;重复执行不增行。
   选取理由(2026-11-30):
     · GD-2026-11-0007 第 5 行是"最近的 (工单号+行号) 唯一、未开单、未结案、
       且产品有 **TB 半成品档案"的工单行 ⇒ 组装领料与混料领料两条链都能跑通。
     · GD-2026-10-0225 第 4 行虽有 id 1032/852 两行(同号同行),扫工单码会取错产品,故不用。
   ============================================================ */
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;

IF DB_NAME() <> N'HSDZ_MES_TEST'
BEGIN
    RAISERROR(N'本脚本只允许在 HSDZ_MES_TEST 执行(当前库不是测试库)', 16, 1);
    RETURN;
END

DECLARE @user nvarchar(100) = N'admin';
DECLARE @asmNo nvarchar(100) = N'BOM-2026-11-0001';
DECLARE @mixNo nvarchar(100) = N'MIX-2026-11-0001';
DECLARE @prod  nvarchar(200) = N'C-95-13';
DECLARE @prodName nvarchar(400) = N'006项目/功能炭棒滤芯';
DECLARE @prodSpec nvarchar(400) = N'57*21*66.5';

/* ---------- 0) 清掉上一版按错工单写的数据(产品不是 C-95-13 的行) ---------- */
DELETE FROM dbo.bs_asm_bom WHERE 单据编号 = @asmNo AND 产品编码 <> @prod;
DELETE FROM dbo.bs_mix_bom WHERE 单据编号 = @mixNo AND 产品编号 <> @prod;

/* ---------- ① 组装物料清单:2 行(半成品 **TB + 无纺布) ---------- */
IF NOT EXISTS (SELECT 1 FROM dbo.bs_asm_bom WHERE 单据编号 = @asmNo)
BEGIN
    INSERT INTO dbo.bs_asm_bom
        (单据编号, 产品编码, 产品名称, 规格型号, 工序, 版本号, 默认BOM, 工艺路线名称, 来源, 状态,
         行序, 子件编码, 子件名称, 子件规格, 计量单位, 标准用量, 用量分子, 用量分母, 损耗量, 行备注,
         asp_user1, asp_time1, asp_cancel)
    VALUES
        (@asmNo, @prod, @prodName, @prodSpec, N'组装', N'V0001', N'是', N'', N'手机端测试预置_20261130', N'启用',
         1, N'C-95-13**TB', N'006项目/功能炭棒滤芯', @prodSpec, N'支', 1.0000, 1, 1, 0, N'半成品(混料领料按它取数)',
         @user, GETDATE(), 'N'),
        (@asmNo, @prod, @prodName, @prodSpec, N'组装', N'V0001', N'是', N'', N'手机端测试预置_20261130', N'启用',
         2, N'YJ-XWR-031', N'白色无纺布80g', N'119*135', N'张', 1.0000, 1, 1, 0, N'',
         @user, GETDATE(), 'N');
    PRINT N'[组装物料清单] 已新建 ' + @asmNo + N'(2 行)';
END
ELSE PRINT N'[组装物料清单] ' + @asmNo + N' 已存在,跳过';

/* ---------- ② 混料物料清单:2 行(活性炭粉 + 胶粉) ---------- */
IF NOT EXISTS (SELECT 1 FROM dbo.bs_mix_bom WHERE 单据编号 = @mixNo)
BEGIN
    INSERT INTO dbo.bs_mix_bom
        (单据编号, 产品编号, 产品名称, 烧结类型, 来源单号, 版本号, 状态,
         行序, 物料种类, 物料编号, 物料名称, 添加比例, 单支含量g, 设计添加量, 行备注,
         asp_user1, asp_time1, asp_cancel)
    VALUES
        (@mixNo, @prod, @prodName, N'烧结工艺清单', N'手机端测试预置_20261130', N'V0001', N'启用',
         1, N'主料', N'YJ-XH-002', N'鑫恒酸洗(80-250)', N'60%', N'120', N'120',
         N'单支含量 120g(kg 料按 /1000 记账)', @user, GETDATE(), 'N'),
        (@mixNo, @prod, @prodName, N'烧结工艺清单', N'手机端测试预置_20261130', N'V0001', N'启用',
         2, N'辅料', N'YJ-ZX-003', N'M2-D胶粉', N'20%', N'40', N'40',
         N'单支含量 40g(kg 料按 /1000 记账)', @user, GETDATE(), 'N');
    PRINT N'[混料物料清单] 已新建 ' + @mixNo + N'(2 行)';
END
ELSE PRINT N'[混料物料清单] ' + @mixNo + N' 已存在,跳过';

/* ---------- ③ 号池留痕(FormNoService.next 同格式,防以后发重号) ---------- */
IF NOT EXISTS (SELECT 1 FROM dbo.s_allno WHERE dh = @asmNo)
    INSERT INTO dbo.s_allno (comm, dh, lb, ny, asp_user1, asp_time1, asp_cancel)
    VALUES ('0', @asmNo, 'BOM', CONVERT(char(7), GETDATE(), 120), @user, GETDATE(), 'N');
IF NOT EXISTS (SELECT 1 FROM dbo.s_allno WHERE dh = @mixNo)
    INSERT INTO dbo.s_allno (comm, dh, lb, ny, asp_user1, asp_time1, asp_cancel)
    VALUES ('0', @mixNo, 'MIX', CONVERT(char(7), GETDATE(), 120), @user, GETDATE(), 'N');

/* ---------- 自检 ---------- */
PRINT N'=== 自检:两张清单 ===';
SELECT 单据编号, 产品编码, 行序, 子件编码, 计量单位, 标准用量, 默认BOM, 状态
FROM dbo.bs_asm_bom WHERE 单据编号 = @asmNo ORDER BY 行序;
SELECT 单据编号, 产品编号, 行序, 物料种类, 物料编号, 添加比例, 单支含量g, 烧结类型, 状态
FROM dbo.bs_mix_bom WHERE 单据编号 = @mixNo ORDER BY 行序;

IF (SELECT COUNT(*) FROM dbo.bs_asm_bom WHERE 单据编号=@asmNo AND asp_cancel='N') <> 2
    RAISERROR(N'组装物料清单应为 2 行,实际不符', 16, 1);
IF (SELECT COUNT(*) FROM dbo.bs_mix_bom WHERE 单据编号=@mixNo AND asp_cancel='N') <> 2
    RAISERROR(N'混料物料清单应为 2 行,实际不符', 16, 1);
PRINT N'[PASS] 两张清单各 2 行';
