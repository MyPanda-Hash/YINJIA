-- ============================================================================
-- 混料物料清单(MIX_BOM)「一个产品只保留一张清单」+ 定位键改为 产品编号(2026-12-04)
--
-- 用户口径(2026-12-04 原话):
--   「混料物料清单要是通过烧结工艺清单的成型配方回填的,现在要是一个物料有多个配方,
--     按最新的配方来覆盖。混料物料清单只保留一个bom。烧结工艺清单保持现在不变。」
--
-- 背景:2026-11-18 上线时混料侧的定位键是 **产品编号 + 烧结类型** —— 同一产品的
--   烧结工艺清单(RD_MOLD_PROC)与 X烧结工艺清单(RD_X_SINTER)各建一张,界面上看着就是
--   「一个产品两张 bom」。本次改成 **产品编号** 单键:一个产品只有一张,谁最新归档谁覆盖。
--
-- 本脚本只改**存量数据**:
--   ① 同一产品(产品编号归一:去掉结尾 -tb、去空格、大小写不敏感)若已有多张活着的清单,
--      保留「最新那张」,其余**作废**(只写 yj_doc_status.canceled='Y' + cancel_by/cancel_at,
--      行数据留档不删 —— 与面板「删除单据」同一口径,可随时改回 N 恢复);
--      「最新」的判据 = 产生本清单的烧结单的 yj_doc_status.update_at(最近归档)倒序
--      → 版本号倒序 → 清单单据编号倒序(与 Java 侧 ProcBomArchiveSyncService 完全同序)。
--   ② 列/表中文说明按新口径改写(定位键不再含 烧结类型,烧结类型 降级为来源标记)。
--   代码侧同批改动:ProcBomArchiveSyncService(覆盖 + 归档顺手作废多余清单 + 回填只取最新)、
--   MixBomService(取数排序改按最新)。
--
-- 幂等:没有任何重复时,①影响 0 行,②只更新说明文字;重跑结果不变。
-- 两账套:HSDZ_MES(正式)先、HSDZ_MES_TEST(测试)后,在 tools 目录执行:
--   java -cp lib/mssql-jdbc.jar DbSync.java run migrate-mix-bom-single-per-product-20261207.sql
--   YINJIA_SQL_DB=HSDZ_MES_TEST java -cp lib/mssql-jdbc.jar DbSync.java run migrate-mix-bom-single-per-product-20261207.sql
-- ============================================================================
SET NOCOUNT ON;
GO

-- 0. 前置:表不存在就跳过(新环境还没建过混料清单)
IF OBJECT_ID('dbo.bs_mix_bom') IS NULL
BEGIN
  PRINT N'[SKIP] dbo.bs_mix_bom 不存在(该环境还没有混料物料清单),本脚本无事可做';
  RETURN;
END
GO

-- 1. 改前快照(只读):同产品多张清单的组合(不依赖 STRING_AGG,兼容旧兼容级别)
PRINT N'== 1. 改前:同一产品有多张活着的清单(产品编号已按去 -tb 归一) ==';
SELECT CASE WHEN b.产品编号 LIKE N'%-tb' THEN LEFT(RTRIM(b.产品编号), LEN(RTRIM(b.产品编号)) - 3)
            ELSE RTRIM(b.产品编号) END AS 产品编号,
       b.单据编号, b.烧结类型, b.来源单号, b.版本号, COUNT(*) AS 行数
  FROM dbo.bs_mix_bom b
 WHERE ISNULL(b.asp_cancel,'N') <> 'Y'
   AND NOT EXISTS (SELECT 1 FROM dbo.yj_doc_status s
                    WHERE s.panel_code = 'MIX_BOM' AND s.doc_no = b.单据编号 AND s.canceled = 'Y')
 GROUP BY CASE WHEN b.产品编号 LIKE N'%-tb' THEN LEFT(RTRIM(b.产品编号), LEN(RTRIM(b.产品编号)) - 3)
               ELSE RTRIM(b.产品编号) END,
          b.单据编号, b.烧结类型, b.来源单号, b.版本号
 ORDER BY 1, 2;
GO

-- 2. 算出「每个产品要作废的清单号」(rank 1 = 保留)
IF OBJECT_ID('tempdb..#mixkeep') IS NOT NULL DROP TABLE #mixkeep;
IF OBJECT_ID('tempdb..#mixdrop') IS NOT NULL DROP TABLE #mixdrop;
;WITH norm AS (
    SELECT b.id, b.单据编号,
           ISNULL(b.版本号, N'') AS ver,
           pkey = UPPER(LTRIM(RTRIM(CASE WHEN b.产品编号 LIKE N'%-tb'
                                         THEN LEFT(RTRIM(b.产品编号), LEN(RTRIM(b.产品编号)) - 3)
                                         ELSE b.产品编号 END))),
           -- 产生本清单的那张烧结单的最近状态变动时间(「最新配方」的第一判据)
           src_at = (SELECT ISNULL(MAX(s2.update_at), CONVERT(datetime, '19000101'))
                       FROM dbo.yj_doc_status s2
                      WHERE s2.doc_no = b.来源单号
                        AND s2.panel_code IN ('RD_MOLD_PROC', 'RD_X_SINTER'))
      FROM dbo.bs_mix_bom b
     WHERE ISNULL(b.asp_cancel,'N') <> 'Y'
       AND NOT EXISTS (SELECT 1 FROM dbo.yj_doc_status s
                        WHERE s.panel_code = 'MIX_BOM' AND s.doc_no = b.单据编号 AND s.canceled = 'Y')
), docs AS (
    SELECT pkey, 单据编号, MAX(ver) AS ver, MAX(src_at) AS src_at
      FROM norm
     GROUP BY pkey, 单据编号
), ranked AS (
    SELECT pkey, 单据编号, ver, src_at,
           ROW_NUMBER() OVER (PARTITION BY pkey ORDER BY src_at DESC, ver DESC, 单据编号 DESC) AS rn
      FROM docs
)
SELECT 单据编号, pkey, rn, src_at INTO #mixkeep FROM ranked;
GO

-- 3. 作废 rn > 1 的清单(只写状态位,行数据留档)
DECLARE @keep int, @drop int;
SELECT @keep = COUNT(*) FROM #mixkeep WHERE rn = 1;
SELECT @drop = COUNT(*) FROM #mixkeep WHERE rn > 1;
PRINT N'  保留清单张数=' + CAST(@keep AS nvarchar(10)) + N' / 待作废张数=' + CAST(@drop AS nvarchar(10)) + N'(首次=上面那张表的差集,重跑 0)';

IF @drop > 0
BEGIN
  PRINT N'  == 被作废的清单(产品 / 清单号 / 判定理由:归档时间) ==';
  SELECT k.pkey AS 产品编号, k.单据编号, CONVERT(nvarchar(19), k.src_at, 120) AS 来源单最近归档
    FROM #mixkeep k WHERE k.rn > 1 ORDER BY k.pkey, k.单据编号;

  MERGE dbo.yj_doc_status AS t
  USING (SELECT 单据编号 FROM #mixkeep WHERE rn > 1) AS s
     ON t.panel_code = 'MIX_BOM' AND t.doc_no = s.单据编号
  WHEN MATCHED THEN
    UPDATE SET canceled = 'Y', cancel_by = N'migration(混料清单只保留一张)', cancel_at = GETDATE(), update_at = GETDATE()
  WHEN NOT MATCHED THEN
    INSERT (panel_code, doc_no, canceled, cancel_by, cancel_at, update_at)
    VALUES ('MIX_BOM', s.单据编号, 'Y', N'migration(混料清单只保留一张)', GETDATE(), GETDATE());
  PRINT N'  作废完成(行数=上面待作废张数)';
END
ELSE
  PRINT N'  没有重复清单,跳过作废';
GO

-- 4. 中文说明按新口径改写(定位键 = 产品编号;烧结类型 = 来源标记)
IF COL_LENGTH('dbo.bs_mix_bom', '产品编号') IS NOT NULL
  EXEC sp_updateextendedproperty N'MS_Description',
    N'产品编号(取自烧结单表头「产品编号」,**写入前去掉末尾 -tb 后缀**;2026-12-04 起它是本表的**唯一定位键** —— 一个产品只有一张清单,最新归档的那张配方覆盖它)',
    N'SCHEMA', N'dbo', N'TABLE', N'bs_mix_bom', N'COLUMN', N'产品编号';
IF COL_LENGTH('dbo.bs_mix_bom', '烧结类型') IS NOT NULL
  EXEC sp_updateextendedproperty N'MS_Description',
    N'烧结类型(来源标记:烧结工艺清单 = 来自 RD_MOLD_PROC,X烧结工艺清单 = 来自 RD_X_SINTER;**不是定位键** —— 2026-12-04 起一个产品只有一张清单,谁最新归档这张显示谁)',
    N'SCHEMA', N'dbo', N'TABLE', N'bs_mix_bom', N'COLUMN', N'烧结类型';
IF COL_LENGTH('dbo.bs_mix_bom', '来源单号') IS NOT NULL
  EXEC sp_updateextendedproperty N'MS_Description',
    N'来源单号(产生本张清单的烧结工艺清单/X烧结工艺清单单据号;同一产品重新归档时被最新那张覆盖)',
    N'SCHEMA', N'dbo', N'TABLE', N'bs_mix_bom', N'COLUMN', N'来源单号';
IF OBJECT_ID('dbo.bs_mix_bom') IS NOT NULL
  EXEC sp_updateextendedproperty N'MS_Description',
    N'混料物料清单(烧结侧基础数据;单表 doc 模式按 单据编号 分组,一行=某产品某条混料物料;由「烧结工艺清单 RD_MOLD_PROC / X烧结工艺清单 RD_X_SINTER」归档时从各自配方表同步进来;**一个产品只有一张清单**,最新归档的配方覆盖它,烧结类型 只记来源;migrate-mix-bom-20261118.sql 新建,migrate-mix-bom-single-per-product-20261207.sql 改为单张)',
    N'SCHEMA', N'dbo', N'TABLE', N'bs_mix_bom';
GO

-- 5. 自检(三态:0 重复=通过 / 仍有重复=报错)
DECLARE @dupProducts int, @dupDocs int;
IF OBJECT_ID('dbo.bs_mix_bom') IS NULL
BEGIN
  PRINT N'[SKIP] 表不存在,跳过自检';
END
ELSE
BEGIN
  SELECT @dupProducts = COUNT(*) FROM (
      SELECT CASE WHEN b.产品编号 LIKE N'%-tb' THEN LEFT(RTRIM(b.产品编号), LEN(RTRIM(b.产品编号)) - 3)
                  ELSE RTRIM(b.产品编号) END AS pkey
        FROM dbo.bs_mix_bom b
       WHERE ISNULL(b.asp_cancel,'N') <> 'Y'
         AND NOT EXISTS (SELECT 1 FROM dbo.yj_doc_status s
                          WHERE s.panel_code = 'MIX_BOM' AND s.doc_no = b.单据编号 AND s.canceled = 'Y')
       GROUP BY CASE WHEN b.产品编号 LIKE N'%-tb' THEN LEFT(RTRIM(b.产品编号), LEN(RTRIM(b.产品编号)) - 3)
                     ELSE RTRIM(b.产品编号) END
      HAVING COUNT(DISTINCT b.单据编号) > 1
  ) x;
  SELECT @dupDocs = COUNT(DISTINCT 单据编号) FROM dbo.bs_mix_bom WHERE ISNULL(asp_cancel,'N') <> 'Y';

  PRINT N'== 5. 自检:同产品仍有多张的组合=' + CAST(@dupProducts AS nvarchar(10))
      + N' / 活着的清单张数=' + CAST(@dupDocs AS nvarchar(10));
  IF @dupProducts > 0
    RAISERROR(N'混料物料清单仍有产品挂着多张清单,单张化未完成', 16, 1);
  ELSE
    PRINT N'[PASS] 混料物料清单已是「一个产品一张」';
END
GO

-- 6. 改后快照
PRINT N'== 6. 改后:混料物料清单全部单据(含已作废标记) ==';
SELECT b.产品编号, b.单据编号, b.烧结类型, b.来源单号, b.版本号,
       ISNULL((SELECT TOP 1 s.canceled FROM dbo.yj_doc_status s
                WHERE s.panel_code = 'MIX_BOM' AND s.doc_no = b.单据编号), N'N') AS 已作废,
       COUNT(*) AS 行数
  FROM dbo.bs_mix_bom b
 WHERE ISNULL(b.asp_cancel,'N') <> 'Y'
 GROUP BY b.产品编号, b.单据编号, b.烧结类型, b.来源单号, b.版本号
 ORDER BY b.产品编号, b.单据编号;
GO
