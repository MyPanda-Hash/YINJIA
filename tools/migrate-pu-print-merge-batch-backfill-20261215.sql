/* ============================================================
   migrate-pu-print-merge-batch-backfill-20261215.sql — 2026-12-15
   给**历史合单送货单**补「合并批次」

   背景(用户口径 2026-12-15 第三轮):
     「跳转后的界面也和合单生单的选单界面一样,并且只能选一张,因为我们是对着一张送货单打印的
      (**之前就有合并送货单了**)」
   ⇒ 历史送货单打印页按「一张送货单」成组(合单落下的 N 张 MP 共用「合并批次」= 纸上那一张)。
     列是 2026-12-15 才加的,之前打的合单记录 `合并批次` 为空 ⇒ 会散成 N 张单,老单没法一键整批。

   口径(只认能证明的):
     · 同一 `供应商编码` + **同一 `打印时间`(同一秒)** + 版式=无金额 + 存活,且**至少 2 张** ⇒ 判为一次合单;
     · 写入 `MB-LEGACY-<yyyyMMddHHmmss>`(与线上 `MB-…` 区分开,便于回滚识别);
     · 单张打印(组内只有 1 张)一律不动;**已有 `合并批次` 的一律不覆盖**(只补空);
     · 只处理版式=无金额(有金额记录不参与)。

   幂等:只补 `合并批次 IS NULL OR = N''`;重复执行影响 0 行;末尾三态自检。
   **两个账套都要执行**。
   ============================================================ */
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

IF DB_NAME() NOT IN (N'HSDZ_MES', N'HSDZ_MES_TEST')
BEGIN
    THROW 51200, N'请显式选择 HSDZ_MES 或 HSDZ_MES_TEST,禁止在其他数据库执行。', 1;
END
GO

IF COL_LENGTH(N'dbo.bd_pu_print', N'合并批次') IS NULL
BEGIN
    THROW 51201, N'bd_pu_print.[合并批次] 不存在:请先跑 migrate-pu-print-merge-batch-20261215.sql。', 1;
END
GO

/* ① 找出"同供应商 + 同一秒打印 + 至少 2 张"的空批次分组
   ⚠ 临时表**必须用本脚本专属名**:DbSync/run_migrations 是**一条连接跑完整个迁移链**,
     前一条 migrate-doc-batch-per-line-20261209.sql 起的 `#grp`(bid/src/lk…)跑完不删,
     本批在编译期拿到的就是那张旧 #grp(没有 sup 列)⇒ 2026-12-15 实测
     「Invalid column name 'sup'」整脚本判失败(§5⑤-1 批编译期列名,换名最省事)。 */
IF OBJECT_ID(N'tempdb..#pu_merge_grp') IS NOT NULL DROP TABLE #pu_merge_grp;
SELECT h.[供应商编码] AS sup,
       CONVERT(varchar(19), h.[打印时间], 120) AS sec,
       COUNT(*) AS cnt
INTO #pu_merge_grp
FROM bd_pu_print h
WHERE h.[打印版式] = N'无金额'
  AND ISNULL(h.asp_cancel, 'N') <> 'Y'
  AND (h.[合并批次] IS NULL OR h.[合并批次] = N'')
  AND h.[打印时间] IS NOT NULL
GROUP BY h.[供应商编码], CONVERT(varchar(19), h.[打印时间], 120)
HAVING COUNT(*) >= 2;

DECLARE @groups int = (SELECT COUNT(*) FROM #pu_merge_grp);
PRINT N'[INFO] 可补的历史合单分组数:' + CAST(@groups AS nvarchar(20));

/* ② 逐组回填(批次号 = MB-LEGACY-<毫秒级不可得,用秒 + 组序号> 保证唯一) */
DECLARE @sup nvarchar(50), @sec varchar(19), @i int = 0, @batch nvarchar(40), @n int;
DECLARE cur CURSOR LOCAL FAST_FORWARD FOR SELECT sup, sec FROM #pu_merge_grp ORDER BY sec, sup;
OPEN cur;
FETCH NEXT FROM cur INTO @sup, @sec;
WHILE @@FETCH_STATUS = 0
BEGIN
    SET @i = @i + 1;
    SET @batch = N'MB-LEGACY-' + REPLACE(REPLACE(REPLACE(@sec, '-', ''), ':', ''), ' ', '') + N'-' + RIGHT(N'000' + CAST(@i AS nvarchar(10)), 3);
    UPDATE bd_pu_print
       SET [合并批次] = @batch
     WHERE [打印版式] = N'无金额'
       AND ISNULL(asp_cancel, 'N') <> 'Y'
       AND (([合并批次] IS NULL) OR ([合并批次] = N''))
       AND ISNULL([供应商编码], N'') = ISNULL(@sup, N'')
       AND CONVERT(varchar(19), [打印时间], 120) = @sec;
    SET @n = @@ROWCOUNT;
    PRINT N'[OK] ' + ISNULL(@sup, N'(空)') + N' @ ' + @sec + N' → ' + @batch + N' (' + CAST(@n AS nvarchar(10)) + N' 张)';
    FETCH NEXT FROM cur INTO @sup, @sec;
END
CLOSE cur;
DEALLOCATE cur;

/* ②-2 顺手把带空格的旧批次号规整掉(幂等) */
UPDATE bd_pu_print
   SET [合并批次] = REPLACE(REPLACE([合并批次], N' ', N''), N'  ', N'')
 WHERE [合并批次] LIKE N'MB-LEGACY-% %';
/* ③ 三态自检 */
DECLARE @left int = (
    SELECT COUNT(*) FROM (
        SELECT h.[供应商编码], CONVERT(varchar(19), h.[打印时间], 120) AS sec
        FROM bd_pu_print h
        WHERE h.[打印版式] = N'无金额' AND ISNULL(h.asp_cancel, 'N') <> 'Y'
          AND (h.[合并批次] IS NULL OR h.[合并批次] = N'')
          AND h.[打印时间] IS NOT NULL
        GROUP BY h.[供应商编码], CONVERT(varchar(19), h.[打印时间], 120)
        HAVING COUNT(*) >= 2
    ) x);
IF @left <> 0
    THROW 51202, N'仍有可判定的历史合单分组未回填(见上面 [INFO]),请复查。', 1;
PRINT N'[PASS] 历史合单送货单的「合并批次」已补齐(单张打印的记录保持为空)。';
