/* ============================================================================
   migrate-mix-bom-version-20261206.sql
   混料物料清单(bs_mix_bom)表头「版本号」← 烧结工艺清单表头版本号(**覆盖更新**)

   用户口径(2026-12-06,原话):
     「混料物料清单要把烧结工艺清单的版本号也带入表头,并且也是覆盖更新。
       这样扫码混料的记录才可以带入配方版本号」

   为什么单独跑一条:
     · 归档入口(ButtonService.markArchived → ProcBomArchiveSyncService.syncSinterProc)
       本来就会把 版本号 写进清单每行(= 单表 doc 模式的「表头」),但那是**归档那一刻**才写;
       2026-12-06 之前同步出来的清单,这一格是空的/旧的,现场也不会再去重新归档一遍 ⇒
       扫码混料纸面「配方版本号」永远是空。
     · 本脚本按「来源单号」把源烧结单(rd_mold_proc_head / rd_x_sinter_head)表头版本号
       **覆盖**回清单(不是只在空值时补):用户口径是"也是覆盖更新",清单那格只是"这张清单从哪来"
       的副本,不是独立可编辑的事实。

   范围与口径:
     ① 只认**已归档 + 未作废**的烧结单(yj_doc_status.archived='Y' 且 canceled<>'Y'
        —— 与 ProcBomArchiveSyncService 取数一致;未归档/已作废的配方不能成为清单来头);
     ② 只按 `bs_mix_bom.来源单号` 精确匹配(同步时写的就是源单号);源单号为空/查不到的清单
        不动(那是手工维护或历史脏数据,不猜版本);
     ③ 源单版本号为空的不写(不拿空串覆盖已有值);
     ④ 行级操作:同一张清单的每行都写同一个值(单表 doc 模式,表头值落在每行);
     ⑤ 幂等:重跑结果一致;末尾打印前后对比与守卫。

   执行(两账套,先正式后测试):
     cd tools && java -cp lib/mssql-jdbc.jar DbSync.java run migrate-mix-bom-version-20261206.sql
     YINJIA_SQL_DB=HSDZ_MES_TEST java -cp lib/mssql-jdbc.jar DbSync.java run migrate-mix-bom-version-20261206.sql
   ============================================================================ */
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() NOT IN (N'HSDZ_MES', N'HSDZ_MES_TEST')
    THROW 51000, N'请显式选择 HSDZ_MES 或 HSDZ_MES_TEST,禁止在其他数据库执行。', 1;

IF OBJECT_ID(N'dbo.bs_mix_bom', N'U') IS NULL
    THROW 51000, N'bs_mix_bom 不存在(请先跑 migrate-mix-bom-20261118.sql)。', 1;

DECLARE @nullBefore int, @nullAfter int, @changed int;

BEGIN TRY
    BEGIN TRANSACTION;

    /* ── ⓪ 基线:改动前「版本号为空」的行数(守卫用) ───────────────────────── */
    SELECT @nullBefore = COUNT(*) FROM dbo.bs_mix_bom
     WHERE ISNULL(asp_cancel,'N') <> 'Y'
       AND (版本号 IS NULL OR LTRIM(RTRIM(版本号)) = '');

    /* ── ① 源单表头版本号(已归档 + 未作废的烧结工艺清单 / X烧结工艺清单) ──── */
    IF OBJECT_ID(N'dbo.rd_mold_proc_head', N'U') IS NOT NULL
       AND OBJECT_ID(N'dbo.rd_x_sinter_head', N'U') IS NOT NULL
    BEGIN
        ;WITH src AS (
            SELECT h.单据编号 AS no, ISNULL(h.版本号, N'') AS ver
              FROM dbo.rd_mold_proc_head h
              JOIN dbo.yj_doc_status s ON s.panel_code = N'RD_MOLD_PROC' AND s.doc_no = h.单据编号
             WHERE ISNULL(s.archived,'N') = 'Y' AND ISNULL(s.canceled,'N') <> 'Y'
               AND ISNULL(h.asp_cancel,'N') <> 'Y'
            UNION ALL
            SELECT h.单据编号, ISNULL(h.版本号, N'')
              FROM dbo.rd_x_sinter_head h
              JOIN dbo.yj_doc_status s ON s.panel_code = N'RD_X_SINTER' AND s.doc_no = h.单据编号
             WHERE ISNULL(s.archived,'N') = 'Y' AND ISNULL(s.canceled,'N') <> 'Y'
               AND ISNULL(h.asp_cancel,'N') <> 'Y'
        )
        UPDATE b
           SET b.版本号 = src.ver
          FROM dbo.bs_mix_bom b
          JOIN src ON src.no = b.来源单号
         WHERE ISNULL(b.asp_cancel,'N') <> 'Y'
           AND LTRIM(RTRIM(src.ver)) <> ''
           -- 已经有同值的不重复写(减少无谓更新;值不同则覆盖,这就是"覆盖更新")
           AND ISNULL(b.版本号, N'') <> src.ver;

        SET @changed = @@ROWCOUNT;
    END
    ELSE
    BEGIN
        SET @changed = 0;
        PRINT N'[SKIP] 烧结工艺清单头表缺失(rd_mold_proc_head / rd_x_sinter_head),本库跳过版本号回填';
    END

    /* ── ② 收尾自查 ─────────────────────────────────────────────────────────── */
    SELECT @nullAfter = COUNT(*) FROM dbo.bs_mix_bom
     WHERE ISNULL(asp_cancel,'N') <> 'Y'
       AND (版本号 IS NULL OR LTRIM(RTRIM(版本号)) = '');

    PRINT N'[INFO] 版本号为空的行:' + CONVERT(nvarchar(20), @nullBefore) + N' → '
        + CONVERT(nvarchar(20), @nullAfter) + N';本次覆盖写入行数:' + CONVERT(nvarchar(20), @changed);

    -- 覆盖只许让"空值变少"或"值被更正",不许凭空多出空值
    IF @nullAfter > @nullBefore
        THROW 51000, N'回填后「版本号为空」的行数反而变多:检查上面的 JOIN 条件', 1;

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO

SELECT b.单据编号, b.产品编号, ISNULL(b.版本号, N'') AS 版本号, ISNULL(b.来源单号, N'') AS 来源单号,
       COUNT(*) AS 行数
  FROM dbo.bs_mix_bom b
 WHERE ISNULL(b.asp_cancel,'N') <> 'Y'
 GROUP BY b.单据编号, b.产品编号, b.版本号, b.来源单号
 ORDER BY b.单据编号;
SELECT N'RESULT: MIX-BOM-VERSION-READY' AS 结果;
