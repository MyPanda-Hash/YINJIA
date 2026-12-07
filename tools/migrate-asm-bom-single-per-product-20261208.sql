-- ============================================================================
-- 组装物料清单(ASM_BOM)「一个产品(同工序)只保留一张清单」(2026-12-08)
--
-- 用户口径(2026-12-08 原话):
--   「组装物料清单是金蝶同步的吗?混料和组装要同步,保证扫码领料的时候,生成的领料单
--     根据的bom是最新的bom。多个bom不能取旧版。」
--
-- 背景:混料侧自 2026-12-04 起是「一个产品只有一张」
--   (tools/migrate-mix-bom-single-per-product-20261207.sql);组装侧此前只做
--   「同产品重复归档覆盖同一张」,**不作废**同产品的其它清单 —— 金蝶 BOM 引出列表里
--   同一产品有 V0001/V0002 两个版本的(正式账套 10 个产品、测试账套 11 个),扫码领料仍会在
--   两个版本里按「默认BOM=是 → 版本号 → 单号」挑一张,旧版一旦带着「默认BOM=是」就会被取走
--   (测试账套实测:C-95-13 的默认清单是 V0001,版本更新的是 C-95-13_V0003)。
--
-- 本脚本只改**存量数据**:
--   ① 同一产品 + 同工序(扫码领料/报工取数按 工序='组装')若已有多张活着的清单,
--      保留「领料会选中的那张」,其余**作废**(只写 yj_doc_status.canceled='Y' +
--      cancel_by/cancel_at,行数据留档不删 —— 与面板「删除单据」同一口径,改回 N 即可恢复);
--      「保留哪张」= 未停用 优先 → 默认BOM=是 优先 → 版本号倒序 → 单据编号倒序
--      (**与 WorkOrderBomService.standardOf / 扫码领料的取数排序逐字同序** ⇒ 领料取到的 BOM
--       内容不变,只是把同产品的旧版本作废、不再并列出现在清单列表里)。
--   ② 列/表中文说明补上新口径(产品编码 = 定位键;版本号/默认BOM 参与"保留哪张"的判定)。
--   代码侧同批改动:ProcBomArchiveSyncService —— 归档顺手作废同产品同工序的多余清单
--   (cancelOtherAsmDocs),resync 回填改成「每产品取最近归档那张源单」(与混料同口径)。
--
-- 幂等:没有重复时 ① 影响 0 行,②只更新说明文字;重跑结果不变。
-- 两账套:HSDZ_MES(正式)先、HSDZ_MES_TEST(测试)后,在 tools 目录执行:
--   java -cp lib/mssql-jdbc.jar DbSync.java run migrate-asm-bom-single-per-product-20261208.sql
--   YINJIA_SQL_DB=HSDZ_MES_TEST java -cp lib/mssql-jdbc.jar DbSync.java run migrate-asm-bom-single-per-product-20261208.sql
-- ============================================================================
SET NOCOUNT ON;
GO

-- 0. 前置:表不存在就跳过(新环境还没导入组装 BOM)
IF OBJECT_ID('dbo.bs_asm_bom') IS NULL
BEGIN
  PRINT N'[SKIP] dbo.bs_asm_bom 不存在(该环境还没有组装物料清单),本脚本无事可做';
  RETURN;
END
GO

-- 1. 改前快照(只读):同一产品(同工序)有多张活着的清单
PRINT N'== 1. 改前:同一产品 + 同工序有多张活着的清单 ==';
SELECT ISNULL(b.工序, N'组装') AS 工序, b.产品编码, b.单据编号,
       ISNULL(b.版本号, N'') AS 版本号, ISNULL(b.默认BOM, N'') AS 默认BOM,
       ISNULL(b.状态, N'') AS 状态, ISNULL(b.来源, N'') AS 来源, COUNT(*) AS 行数
  FROM dbo.bs_asm_bom b
 WHERE ISNULL(b.asp_cancel, 'N') <> 'Y'
   AND NOT EXISTS (SELECT 1 FROM dbo.yj_doc_status s
                    WHERE s.panel_code = 'ASM_BOM' AND s.doc_no = b.单据编号 AND s.canceled = 'Y')
   AND EXISTS (SELECT 1
                 FROM dbo.bs_asm_bom x
                WHERE x.产品编码 = b.产品编码
                  AND ISNULL(x.工序, N'组装') = ISNULL(b.工序, N'组装')
                  AND ISNULL(x.asp_cancel, 'N') <> 'Y'
                  AND NOT EXISTS (SELECT 1 FROM dbo.yj_doc_status s2
                                   WHERE s2.panel_code = 'ASM_BOM' AND s2.doc_no = x.单据编号
                                     AND s2.canceled = 'Y')
                GROUP BY x.产品编码, ISNULL(x.工序, N'组装')
               HAVING COUNT(DISTINCT x.单据编号) > 1)
 GROUP BY ISNULL(b.工序, N'组装'), b.产品编码, b.单据编号, b.版本号, b.默认BOM, b.状态, b.来源
 ORDER BY b.产品编码, b.单据编号;
GO

-- 2. 算出「每个产品+工序要作废的清单号」(rank 1 = 保留;与领料取数同序)
IF OBJECT_ID('tempdb..#asmkeep') IS NOT NULL DROP TABLE #asmkeep;
;WITH live AS (
    SELECT b.产品编码,
           ISNULL(b.工序, N'组装') AS 工序,
           b.单据编号,
           MAX(ISNULL(b.版本号, N'')) AS ver,
           MAX(CASE WHEN ISNULL(b.默认BOM, N'') = N'是' THEN 1 ELSE 0 END) AS is_dft,
           MAX(CASE WHEN ISNULL(b.状态, N'启用') = N'停用' THEN 1 ELSE 0 END) AS is_off
      FROM dbo.bs_asm_bom b
     WHERE ISNULL(b.asp_cancel, 'N') <> 'Y'
       AND NOT EXISTS (SELECT 1 FROM dbo.yj_doc_status s
                        WHERE s.panel_code = 'ASM_BOM' AND s.doc_no = b.单据编号 AND s.canceled = 'Y')
     GROUP BY b.产品编码, ISNULL(b.工序, N'组装'), b.单据编号
), ranked AS (
    SELECT 产品编码, 工序, 单据编号, ver, is_dft, is_off,
           ROW_NUMBER() OVER (PARTITION BY 产品编码, 工序
                              ORDER BY is_off ASC, is_dft DESC, ver DESC, 单据编号 DESC) AS rn
      FROM live
)
SELECT 产品编码, 工序, 单据编号, ver, is_dft, is_off, rn INTO #asmkeep FROM ranked;
GO

-- 3. 作废 rn > 1 的清单(只写状态位,行数据留档)
DECLARE @keep int, @drop int;
SELECT @keep = COUNT(*) FROM #asmkeep WHERE rn = 1;
SELECT @drop = COUNT(*) FROM #asmkeep WHERE rn > 1;
PRINT N'  保留清单张数=' + CAST(@keep AS nvarchar(10)) + N' / 待作废张数=' + CAST(@drop AS nvarchar(10))
    + N'(首次=上面那张表的差集,重跑 0)';

IF @drop > 0
BEGIN
  PRINT N'  == 被作废的清单(产品 / 清单号 / 版本号 / 判定理由) ==';
  SELECT k.产品编码, k.工序, k.单据编号, k.ver AS 版本号,
         CASE WHEN k.is_off = 1 THEN N'已停用'
              WHEN k.is_dft = 0 THEN N'非默认BOM且版本较旧'
              ELSE N'版本较旧' END AS 判定理由
    FROM #asmkeep k WHERE k.rn > 1 ORDER BY k.产品编码, k.单据编号;

  MERGE dbo.yj_doc_status AS t
  USING (SELECT 单据编号 FROM #asmkeep WHERE rn > 1) AS s
     ON t.panel_code = 'ASM_BOM' AND t.doc_no = s.单据编号
  WHEN MATCHED THEN
    UPDATE SET canceled = 'Y', cancel_by = N'migration(组装清单只保留一张)', cancel_at = GETDATE(), update_at = GETDATE()
  WHEN NOT MATCHED THEN
    INSERT (panel_code, doc_no, canceled, cancel_by, cancel_at, update_at)
    VALUES ('ASM_BOM', s.单据编号, 'Y', N'migration(组装清单只保留一张)', GETDATE(), GETDATE());
  PRINT N'  作废完成(行数=上面待作废张数)';
END
ELSE
  PRINT N'  没有重复清单,跳过作废';
GO

-- 4. 中文说明补上新口径
IF COL_LENGTH('dbo.bs_asm_bom', '产品编码') IS NOT NULL
  EXEC sp_updateextendedproperty N'MS_Description',
    N'产品编码(本表的**定位键**;2026-12-08 起一个产品+同工序只保留一张清单,同产品重复归档覆盖这一张,其它版本自动作废)',
    N'SCHEMA', N'dbo', N'TABLE', N'bs_asm_bom', N'COLUMN', N'产品编码';
IF COL_LENGTH('dbo.bs_asm_bom', '版本号') IS NOT NULL
  EXEC sp_updateextendedproperty N'MS_Description',
    N'版本号(工艺清单归档时取自源单表头版本号 / 金蝶 BOM 引出列表自带 V000x;同产品多张时「版本号倒序」决定谁是旧版 —— 旧版会被作废,保证扫码领料不会取到旧 BOM)',
    N'SCHEMA', N'dbo', N'TABLE', N'bs_asm_bom', N'COLUMN', N'版本号';
IF COL_LENGTH('dbo.bs_asm_bom', '默认BOM') IS NOT NULL
  EXEC sp_updateextendedproperty N'MS_Description',
    N'默认BOM(是/否;扫码领料/报工取数时「是」优先,其次版本号倒序、单据编号倒序;同产品只保留一张后该字段只是取数排序的第一判据)',
    N'SCHEMA', N'dbo', N'TABLE', N'bs_asm_bom', N'COLUMN', N'默认BOM';
IF OBJECT_ID('dbo.bs_asm_bom') IS NOT NULL
  EXEC sp_updateextendedproperty N'MS_Description',
    N'组装物料清单(生产基础数据;单表 doc 模式按 单据编号 分组,一行=某产品某个子件;金蝶 BOM 引出列表一次性导入 + 组装工艺清单 RD_ASM_PROC 归档时同步;**一个产品(同工序)只有一张清单**,最新归档覆盖它、旧版本自动作废)',
    N'SCHEMA', N'dbo', N'TABLE', N'bs_asm_bom';
GO

-- 5. 自检(三态:表不存在=跳过 / 0 重复=通过 / 仍有重复=报错)
DECLARE @dupProducts int, @dupDocs int;
IF OBJECT_ID('dbo.bs_asm_bom') IS NULL
BEGIN
  PRINT N'[SKIP] 表不存在,跳过自检';
END
ELSE
BEGIN
  SELECT @dupProducts = COUNT(*) FROM (
      SELECT b.产品编码, ISNULL(b.工序, N'组装') AS 工序
        FROM dbo.bs_asm_bom b
       WHERE ISNULL(b.asp_cancel, 'N') <> 'Y'
         AND NOT EXISTS (SELECT 1 FROM dbo.yj_doc_status s
                          WHERE s.panel_code = 'ASM_BOM' AND s.doc_no = b.单据编号 AND s.canceled = 'Y')
       GROUP BY b.产品编码, ISNULL(b.工序, N'组装')
      HAVING COUNT(DISTINCT b.单据编号) > 1
  ) x;
  SELECT @dupDocs = COUNT(DISTINCT 单据编号) FROM dbo.bs_asm_bom WHERE ISNULL(asp_cancel, 'N') <> 'Y';

  PRINT N'== 5. 自检:同产品(同工序)仍有多张的组合=' + CAST(@dupProducts AS nvarchar(10))
      + N' / 活着的清单张数=' + CAST(@dupDocs AS nvarchar(10));
  IF @dupProducts > 0
    RAISERROR(N'组装物料清单仍有产品挂着多张清单,单张化未完成', 16, 1);
  ELSE
    PRINT N'[PASS] 组装物料清单已是「一个产品一张」';
END
GO

-- 6. 改后快照(含已作废标记)
PRINT N'== 6. 改后:组装物料清单里「被本脚本作废」的清单 ==';
SELECT b.产品编码, ISNULL(b.工序, N'组装') AS 工序, b.单据编号, ISNULL(b.版本号, N'') AS 版本号,
       ISNULL((SELECT TOP 1 s.cancel_by FROM dbo.yj_doc_status s
                WHERE s.panel_code = 'ASM_BOM' AND s.doc_no = b.单据编号), N'') AS cancel_by
  FROM dbo.bs_asm_bom b
 WHERE ISNULL(b.asp_cancel, 'N') <> 'Y'
   AND EXISTS (SELECT 1 FROM dbo.yj_doc_status s
                WHERE s.panel_code = 'ASM_BOM' AND s.doc_no = b.单据编号 AND s.canceled = 'Y'
                  AND s.cancel_by = N'migration(组装清单只保留一张)')
 GROUP BY b.产品编码, ISNULL(b.工序, N'组装'), b.单据编号, b.版本号
 ORDER BY b.产品编码, b.单据编号;
GO
