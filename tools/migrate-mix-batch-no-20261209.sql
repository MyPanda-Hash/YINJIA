/* ============================================================================
   migrate-mix-batch-no-20261209.sql
   扫码混料:配料批次号(年月日+流水)+ 一锅一次混料(最大混料重量 / 本批投料重量)

   用户口径(2026-12-09,原话):
     ·「修改当前的配料记录的配料批次号为年月日期+编号,配料批次号需要能根据当前的物料批次
        增加对应的尾数编号…物料批次相同的时候就不再增加这个配料批次号」
     ·「手机扫码混料需要能够将当前的料多次混料,需要填写最大混料重量,然后根据这个混料重量
        计算这一次混料需要的物料重量。填写的最大重量需要在当前的这次工单混料能固定下来,
        保持不会被关闭后台清零。」
     · 口径确认:① 一锅首个物料批次用 2026120901,出现第二个物料批次后用 2026120902(末两位+1);
        ② 本批每种料应投 = 整单应投 ×(本批混料重量 ÷ 整单应投合计);③ 一批一条混料记录。

   改造前:
     · 配料批次号 = 混料单号(PL…),不是年月日,也没有物料批次维度;
     · 一个工单行只按「整单应投」出量,没有"这一锅混多少"的概念,现场秤量程不够时只能整单投;
     · 手机页填的东西全在内存,退出/刷新就丢(用户要的就是"固定下来不被清零")。

   做的事(幂等):
     ① wo_mixing_list 增 3 列 + 列中文注明:
        [配料批次号] nvarchar(30) NULL   —— 2026120901(年月日+2位当日流水);历史单回填为原单据编号
        [混料重量]   decimal(18,4) NULL  —— 本批投料合计(kg,= 提交时填的/折算后的这一锅重量)
        [混料批次]   int NULL            —— 本工单行第几锅(1,2,3…);历史单按单据编号 DENSE_RANK 回填
     ② plang 增 1 列 + 列中文注明:
        [混料最大重量] decimal(18,4) NULL —— 本工单行每次最多混多少(kg);手机端填一次落库,
                                             以后每次进单据都按它折算本批应投(用户口径"不被清零")
     ③ 历史回填:标记='Y' 且有单据编号的行,配料批次号 = 单据编号(保留原编号可追溯),
        混料批次 = 同一工单行内按单据编号先后 DENSE_RANK。
     ④ 守卫:4 列在 + 历史行回填无遗漏(正式库/测试库同一套判据)。

   为什么不用新表:一锅 = 一张混料单(单据编号)已经成立,混料记录按单据分组;
   这次只是给"这张单"补上批次号/本批重量,并给"工单行"补一个可持久化的最大混料重量。
   半成品称重、标识卡、打印代理都不用改(仍是"一张混料单一件成品")。

   执行(两账套,先正式后测试):
     cd tools && java -cp lib/mssql-jdbc.jar DbSync.java run migrate-mix-batch-no-20261209.sql
     YINJIA_SQL_DB=HSDZ_MES_TEST java -cp lib/mssql-jdbc.jar DbSync.java run migrate-mix-batch-no-20261209.sql
   ============================================================================ */
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() NOT IN (N'HSDZ_MES', N'HSDZ_MES_TEST')
    THROW 51000, N'请显式选择 HSDZ_MES 或 HSDZ_MES_TEST,禁止在其他数据库执行。', 1;

IF OBJECT_ID(N'dbo.wo_mixing_list', N'U') IS NULL
    THROW 51000, N'wo_mixing_list 不存在(请先跑 migrate-wo-mixing-list-20261022.sql)。', 1;
IF OBJECT_ID(N'dbo.plang', N'U') IS NULL
    THROW 51000, N'plang 不存在(生产工单行表),不能在无工单表的库里执行本脚本。', 1;

BEGIN TRY
    BEGIN TRANSACTION;

    /* ── ① 列 ───────────────────────────────────────────────────────────────── */
    IF COL_LENGTH(N'dbo.wo_mixing_list', N'配料批次号') IS NULL
        ALTER TABLE dbo.wo_mixing_list ADD [配料批次号] nvarchar(30) NULL;
    IF COL_LENGTH(N'dbo.wo_mixing_list', N'混料重量') IS NULL
        ALTER TABLE dbo.wo_mixing_list ADD [混料重量] decimal(18,4) NULL;
    IF COL_LENGTH(N'dbo.wo_mixing_list', N'混料批次') IS NULL
        ALTER TABLE dbo.wo_mixing_list ADD [混料批次] int NULL;
    IF COL_LENGTH(N'dbo.plang', N'混料最大重量') IS NULL
        ALTER TABLE dbo.plang ADD [混料最大重量] decimal(18,4) NULL;

    /* ── ② 列中文注明(已存在则更新) ───────────────────────────────────────────── */
    DECLARE @cols TABLE (tbl sysname, col sysname, cmt nvarchar(400), PRIMARY KEY (tbl, col));
    INSERT INTO @cols (tbl, col, cmt) VALUES
        (N'wo_mixing_list', N'配料批次号',
         N'配料批次号:《成型配料记录》纸面「配料批次号」列;年月日+2位当日流水(2026120901),'
         + N'提交时生成,换一批(换物料批次/换锅)末两位+1;历史单据回填为原混料单号(PL…)'),
        (N'wo_mixing_list', N'混料重量',
         N'本批投料合计(kg):提交时按「最大混料重量」折算出来的这一锅重量;'
         + N'本批各物料应投 = 整单应投 ×(本列 ÷ 整单应投合计)'),
        (N'wo_mixing_list', N'混料批次',
         N'本工单行第几锅(1,2,3…):同一工单行分多锅混料时,每锅一张混料单、一条混料记录'),
        (N'plang', N'混料最大重量',
         N'混料最大重量(kg):本工单行每次最多混多少;手机扫码混料页填一次落库,'
         + N'以后每次进单据按它折算本批应投(不会被关闭后台清零)');

    DECLARE @t sysname, @c sysname, @m nvarchar(400);
    DECLARE cur CURSOR LOCAL FAST_FORWARD FOR SELECT tbl, col, cmt FROM @cols;
    OPEN cur; FETCH NEXT FROM cur INTO @t, @c, @m;
    WHILE @@FETCH_STATUS = 0
    BEGIN
        IF EXISTS (SELECT 1 FROM sys.extended_properties
                    WHERE class = 1 AND major_id = OBJECT_ID(N'dbo.' + @t)
                      AND minor_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.' + @t), @c, 'ColumnId')
                      AND name = N'MS_Description')
            EXEC sys.sp_updateextendedproperty N'MS_Description', @m,
                N'SCHEMA', N'dbo', N'TABLE', @t, N'COLUMN', @c;
        ELSE
            EXEC sys.sp_addextendedproperty N'MS_Description', @m,
                N'SCHEMA', N'dbo', N'TABLE', @t, N'COLUMN', @c;
        FETCH NEXT FROM cur INTO @t, @c, @m;
    END
    CLOSE cur; DEALLOCATE cur;

    /* ── ③ 历史回填 ──────────────────────────────────────────────────────────── */
    -- ⚠ 本批刚 ADD 的新列在同一批里**不能被静态引用**(SQL Server 批编译期就解析列名,
    --   报 "Invalid column name")⇒ 回填与守卫一律走 sp_executesql 动态拼串(AGENTS.md §5⑤-1)。
    -- 已提交的历史单据:配料批次号沿用原单据编号(不臆造日期号,纸上仍能对回老记录)
    EXEC(N'UPDATE dbo.wo_mixing_list
              SET 配料批次号 = 单据编号
            WHERE 配料批次号 IS NULL
              AND 标记 = N''Y''
              AND 单据编号 IS NOT NULL
              AND LTRIM(RTRIM(单据编号)) <> N''''');

    -- 混料批次:同一工单行内按单据编号先后排 1,2,3(一张单 = 一锅)
    EXEC(N';WITH docrank AS (
               SELECT l.id,
                      DENSE_RANK() OVER (PARTITION BY l.工单号, l.工单行号
                                         ORDER BY LTRIM(RTRIM(l.单据编号))) AS rn
                 FROM dbo.wo_mixing_list l
                WHERE l.混料批次 IS NULL
                  AND l.标记 = N''Y''
                  AND l.单据编号 IS NOT NULL
                  AND LTRIM(RTRIM(l.单据编号)) <> N''''
           )
           UPDATE w
              SET 混料批次 = d.rn
             FROM dbo.wo_mixing_list w
             JOIN docrank d ON d.id = w.id;');

    /* ── ④ 守卫 ─────────────────────────────────────────────────────────────── */
    IF COL_LENGTH(N'dbo.wo_mixing_list', N'配料批次号') IS NULL
       OR COL_LENGTH(N'dbo.wo_mixing_list', N'混料重量') IS NULL
       OR COL_LENGTH(N'dbo.wo_mixing_list', N'混料批次') IS NULL
       OR COL_LENGTH(N'dbo.plang', N'混料最大重量') IS NULL
        THROW 51000, N'混料批次号改造的 4 个列未建全。', 1;

    EXEC(N'IF EXISTS (SELECT 1 FROM dbo.wo_mixing_list
                        WHERE 标记 = N''Y'' AND 单据编号 IS NOT NULL AND LTRIM(RTRIM(单据编号)) <> N''''
                          AND (配料批次号 IS NULL OR LTRIM(RTRIM(配料批次号)) = N''''))
                THROW 51000, N''历史已提交单据仍有未回填「配料批次号」的行。'', 1;');

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO

SELECT N'wo_mixing_list 新列' AS 检查项,
       SUM(CASE WHEN COL_LENGTH(N'dbo.wo_mixing_list', N'配料批次号') IS NOT NULL THEN 1 ELSE 0 END)
     + SUM(CASE WHEN COL_LENGTH(N'dbo.wo_mixing_list', N'混料重量') IS NOT NULL THEN 1 ELSE 0 END)
     + SUM(CASE WHEN COL_LENGTH(N'dbo.wo_mixing_list', N'混料批次') IS NOT NULL THEN 1 ELSE 0 END) AS 已有,
       3 AS 应有;
SELECT N'plang.混料最大重量' AS 检查项,
       CASE WHEN COL_LENGTH(N'dbo.plang', N'混料最大重量') IS NOT NULL THEN 1 ELSE 0 END AS 已有, 1 AS 应有;
SELECT COUNT(*) AS 已提交行数,
       SUM(CASE WHEN 配料批次号 IS NOT NULL AND LTRIM(RTRIM(配料批次号)) <> N'' THEN 1 ELSE 0 END) AS 已填批次号,
       MAX(混料批次) AS 最大锅次
  FROM dbo.wo_mixing_list WHERE 标记 = N'Y';
SELECT N'RESULT: MIX-BATCH-NO-READY' AS 结果;
