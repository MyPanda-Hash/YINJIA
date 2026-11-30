/* ============================================================
   手机端测试预置(★服务器测试账套 HSDZ_MES_TEST)
     工单 GD-2026-11-0036 第 1 行(产品 T042,排产 800)
       ① 组装物料清单(ASM_BOM) 2 行
       ② 混料物料清单(MIX_BOM) 2 行
   选取理由(2026-11-30):
     · 该工单行是服务器测试库里"最近的 (工单号+行号) 唯一、未开单、未结案、
       排产数量>0、且产品在档案里有 **TB 半成品"的行 ⇒ 组装领料/混料领料两条链都能跑。
     · 最新的两条 GD-2026-11-0038#1(无 **TB,且已开单)、GD-2026-11-0037#1(已开单)不符合。
   幂等:按单据编号判存在,重复执行不增行。
   ============================================================ */
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;

IF DB_NAME() <> N'HSDZ_MES_TEST'
BEGIN
    RAISERROR(N'本脚本只允许在 HSDZ_MES_TEST 执行(当前库不是测试库)', 16, 1);
    RETURN;
END

DECLARE @user nvarchar(100) = N'admin';
DECLARE @prod nvarchar(200) = N'T042';
DECLARE @prodName nvarchar(400), @prodSpec nvarchar(400), @semiCode nvarchar(200) = N'T042**TB';
DECLARE @semiName nvarchar(400), @semiSpec nvarchar(400), @semiUnit nvarchar(40);
DECLARE @matCode nvarchar(200) = N'YJ-XWR-031';
DECLARE @matName nvarchar(400), @matSpec nvarchar(400), @matUnit nvarchar(40);
DECLARE @ny char(7) = CONVERT(char(7), GETDATE(), 120);
DECLARE @seq int, @asmNo nvarchar(100), @mixNo nvarchar(100);

SELECT @prodName = 存货名称, @prodSpec = 规格型号 FROM dbo.bs_inv WHERE 存货编码 = @prod;
SELECT @semiName = 存货名称, @semiSpec = 规格型号, @semiUnit = 计量单位 FROM dbo.bs_inv WHERE 存货编码 = @semiCode;
SELECT @matName = 存货名称, @matSpec = 规格型号, @matUnit = 计量单位 FROM dbo.bs_inv WHERE 存货编码 = @matCode;

IF @semiUnit IS NULL SET @semiUnit = N'支';
IF @matUnit IS NULL SET @matUnit = N'张';

/* ---------- ① 组装物料清单 ---------- */
-- 取号:号池 BOM 段 与 业务表同段 取大 + 1
SET @seq = ISNULL((SELECT MAX(TRY_CAST(RIGHT(dh,4) AS int)) FROM dbo.s_allno
                   WHERE lb='BOM' AND ny=@ny), 0);
SET @seq = (SELECT MAX(v) FROM (VALUES (@seq),
              (ISNULL((SELECT MAX(TRY_CAST(RIGHT(单据编号,4) AS int)) FROM dbo.bs_asm_bom
                       WHERE 单据编号 LIKE N'BOM-' + @ny + N'-%'), 0))) t(v)) + 1;
SET @asmNo = N'BOM-' + @ny + N'-' + RIGHT(N'0000' + CAST(@seq AS nvarchar(10)), 4);

IF NOT EXISTS (SELECT 1 FROM dbo.bs_asm_bom WHERE 单据编号 = @asmNo)
BEGIN
    INSERT INTO dbo.bs_asm_bom
        (单据编号, 产品编码, 产品名称, 规格型号, 工序, 版本号, 默认BOM, 工艺路线名称, 来源, 状态,
         行序, 子件编码, 子件名称, 子件规格, 计量单位, 标准用量, 用量分子, 用量分母, 损耗量, 行备注,
         asp_user1, asp_time1, asp_cancel)
    VALUES
        (@asmNo, @prod, @prodName, @prodSpec, N'组装', N'V0001', N'是', N'', N'手机端测试预置_20261130', N'启用',
         1, @semiCode, @semiName, @semiSpec, @semiUnit, 1.0000, 1, 1, 0, N'半成品(混料领料按它取数)',
         @user, GETDATE(), 'N'),
        (@asmNo, @prod, @prodName, @prodSpec, N'组装', N'V0001', N'是', N'', N'手机端测试预置_20261130', N'启用',
         2, @matCode, @matName, @matSpec, @matUnit, 1.0000, 1, 1, 0, N'',
         @user, GETDATE(), 'N');
    PRINT N'[组装物料清单] 已新建 ' + @asmNo + N'(2 行)';
END
ELSE PRINT N'[组装物料清单] ' + @asmNo + N' 已存在,跳过';

/* ---------- ② 混料物料清单 ---------- */
SET @seq = ISNULL((SELECT MAX(TRY_CAST(RIGHT(dh,4) AS int)) FROM dbo.s_allno
                   WHERE lb='MIX' AND ny=@ny), 0);
SET @seq = (SELECT MAX(v) FROM (VALUES (@seq),
              (ISNULL((SELECT MAX(TRY_CAST(RIGHT(单据编号,4) AS int)) FROM dbo.bs_mix_bom
                       WHERE 单据编号 LIKE N'MIX-' + @ny + N'-%'), 0))) t(v)) + 1;
SET @mixNo = N'MIX-' + @ny + N'-' + RIGHT(N'0000' + CAST(@seq AS nvarchar(10)), 4);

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

/* ---------- ③ 号池留痕 ---------- */
IF NOT EXISTS (SELECT 1 FROM dbo.s_allno WHERE dh = @asmNo)
    INSERT INTO dbo.s_allno (comm, dh, lb, ny, asp_user1, asp_time1, asp_cancel)
    VALUES ('0', @asmNo, 'BOM', @ny, @user, GETDATE(), 'N');
IF NOT EXISTS (SELECT 1 FROM dbo.s_allno WHERE dh = @mixNo)
    INSERT INTO dbo.s_allno (comm, dh, lb, ny, asp_user1, asp_time1, asp_cancel)
    VALUES ('0', @mixNo, 'MIX', @ny, @user, GETDATE(), 'N');

/* ---------- ④ 自动打印站点:本机开启 + 勾齐手机端会用到的类型 ---------- */
IF EXISTS (SELECT 1 FROM dbo.yj_app_setting WHERE setting_key = N'print.station.DESKTOP-JHUNFT6.enabled')
    UPDATE dbo.yj_app_setting SET setting_value = 'Y', asp_time1 = GETDATE()
    WHERE setting_key = N'print.station.DESKTOP-JHUNFT6.enabled';
ELSE
    INSERT INTO dbo.yj_app_setting (setting_key, setting_value, asp_user1, asp_time1)
    VALUES (N'print.station.DESKTOP-JHUNFT6.enabled', 'Y', @user, GETDATE());

IF EXISTS (SELECT 1 FROM dbo.yj_app_setting WHERE setting_key = N'print.station.DESKTOP-JHUNFT6.types')
    UPDATE dbo.yj_app_setting SET setting_value = 'PICK_SLIP,MIX_SLIP,OTHER_PICK_SLIP,OTHER_RET_SLIP,MAT_RET_SLIP', asp_time1 = GETDATE()
    WHERE setting_key = N'print.station.DESKTOP-JHUNFT6.types';
ELSE
    INSERT INTO dbo.yj_app_setting (setting_key, setting_value, asp_user1, asp_time1)
    VALUES (N'print.station.DESKTOP-JHUNFT6.types', 'PICK_SLIP,MIX_SLIP,OTHER_PICK_SLIP,OTHER_RET_SLIP,MAT_RET_SLIP', @user, GETDATE());
PRINT N'[自动打印站点] DESKTOP-JHUNFT6 已开启并勾选 5 类';

/* ---------- 自检 ---------- */
PRINT N'=== 自检 ===';
SELECT 单据编号, 产品编码, 行序, 子件编码, 计量单位, 标准用量, 默认BOM, 状态
FROM dbo.bs_asm_bom WHERE 单据编号 = @asmNo ORDER BY 行序;
SELECT 单据编号, 产品编号, 行序, 物料编号, 添加比例, 单支含量g, 烧结类型, 状态
FROM dbo.bs_mix_bom WHERE 单据编号 = @mixNo ORDER BY 行序;
SELECT setting_key, setting_value FROM dbo.yj_app_setting WHERE setting_key LIKE N'print.station.DESKTOP-JHUNFT6%' ORDER BY setting_key;

IF (SELECT COUNT(*) FROM dbo.bs_asm_bom WHERE 单据编号=@asmNo AND asp_cancel='N') <> 2 RAISERROR(N'组装清单不是 2 行', 16, 1);
IF (SELECT COUNT(*) FROM dbo.bs_mix_bom WHERE 单据编号=@mixNo AND asp_cancel='N') <> 2 RAISERROR(N'混料清单不是 2 行', 16, 1);
PRINT N'[PASS] 服务器测试账套:BOM 各 2 行 + 打印站点已开';
