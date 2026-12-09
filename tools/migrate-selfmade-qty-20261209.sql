/* ============================================================================
   migrate-selfmade-qty-20261209.sql
   研发管理 · 自制料（RD_SELFMADE）：子批次后面增加「数量」，供二维码取总数量

   用户口径(2026-12-09,原话):
     「为当前的自制料增加填写数量子批次后面,并修改当前的二维码格式为
       材料名#主批次#总数量(就是所有的子批次填写的数量之和)。」

   改动:
     ① rd_selfmade_detail 增加 [数量] decimal(18,4) NULL（规范：数量一律正式 decimal 列，
        不用 备用N 文本列 —— 文本排序 9>10、也没法在库里合计）；
     ② yj_field 登记 RD_SELFMADE.数量：place=detail、seq=25（子批次 20 与流程卡 30 之间）、
        data_type=小数、可编辑、非必填；录入页/查询页的保存与取数都按 label 走；
     ③ 列级 MS_Description（数据库规范：数量列必须有中文注明）；
     ④ 译名 数量=en:Quantity（与既有 field 译名同键，已存在则不重复插）。

   幂等：ALTER 用 COL_LENGTH 守卫、元数据/译名用 NOT EXISTS；两账套都执行。
   历史行数量为 NULL（当时没这一格），显示为空白、不计入总数量 —— 不猜历史值。

   执行(两账套，先正式后测试):
     cd tools && java -cp lib/mssql-jdbc.jar DbSync.java
     YINJIA_SQL_DB=HSDZ_MES_TEST java -cp lib/mssql-jdbc.jar DbSync.java
   ============================================================================ */
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() NOT IN (N'HSDZ_MES', N'HSDZ_MES_TEST')
    THROW 51000, N'请显式选择 HSDZ_MES 或 HSDZ_MES_TEST,禁止在其他数据库执行。', 1;

IF OBJECT_ID(N'dbo.rd_selfmade_detail', N'U') IS NULL
    THROW 51000, N'rd_selfmade_detail 不存在(请先跑 migrate-selfmade-20261119.sql)。', 1;

/* ── ① 明细表加「数量」列 ───────────────────────────────────────────────────
   ⚠ 后面几批要按名字引用新列，必须单独一批加列（同批编译期看不到刚加的列）。 */
IF COL_LENGTH(N'dbo.rd_selfmade_detail', N'数量') IS NULL
BEGIN
    ALTER TABLE dbo.rd_selfmade_detail ADD [数量] decimal(18,4) NULL;
    PRINT N'① rd_selfmade_detail.[数量] 已添加';
END
ELSE PRINT N'① rd_selfmade_detail.[数量] 已存在，跳过';
GO

SET NOCOUNT ON;
SET XACT_ABORT ON;
BEGIN TRY
    BEGIN TRANSACTION;

    /* ── ② 列级中文注明(已有不覆盖；按规范必须带 ep.class=1) ───────────────── */
    IF NOT EXISTS (SELECT 1 FROM sys.extended_properties ep
                    JOIN sys.columns c ON c.object_id = ep.major_id AND c.column_id = ep.minor_id
                   WHERE ep.major_id = OBJECT_ID(N'dbo.rd_selfmade_detail')
                     AND ep.name = N'MS_Description' AND ep.class = 1
                     AND c.name = N'数量')
        EXEC sp_addextendedproperty N'MS_Description',
            N'数量（一个子批次填写的数量；本单总数量 = 所有子批次数量之和，用于二维码第三段）',
            N'SCHEMA', N'dbo', N'TABLE', N'rd_selfmade_detail', N'COLUMN', N'数量';

    /* ── ③ yj_field 登记：明细字段，排在子批次与流程卡之间 ─────────────────── */
    IF NOT EXISTS (SELECT 1 FROM yj_field WHERE panel_code = N'RD_SELFMADE' AND label = N'数量')
        INSERT INTO yj_field (panel_code, col_name, label, data_type, place, seq, width,
                              editable, required, hidden, visible)
        VALUES (N'RD_SELFMADE', N'数量', N'数量', N'小数', 'detail', 25, 100, 1, 0, 0, 1);

    /* ── ④ 译名(共享标签「数量」通常已有；缺了就补 en) ───────────────────── */
    IF NOT EXISTS (SELECT 1 FROM yj_translation WHERE scope = N'field' AND ref_key = N'数量' AND locale = N'en')
        INSERT INTO yj_translation (scope, ref_key, locale, text, source)
        VALUES (N'field', N'数量', N'en', N'Quantity', N'manual');

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH
GO

/* ── ⑤ 自检 ──────────────────────────────────────────────────────────────── */
SET NOCOUNT ON;
BEGIN TRY
    BEGIN TRANSACTION;

    IF COL_LENGTH(N'dbo.rd_selfmade_detail', N'数量') IS NULL
        THROW 51000, N'[selfmade-qty] 数量列未就绪', 1;

    IF NOT EXISTS (SELECT 1 FROM yj_field
                    WHERE panel_code = N'RD_SELFMADE' AND label = N'数量'
                      AND data_type = N'小数' AND place = 'detail' AND visible = 1)
        THROW 51000, N'[selfmade-qty] yj_field 未登记 RD_SELFMADE.数量', 1;

    IF NOT EXISTS (SELECT 1 FROM sys.extended_properties ep
                    JOIN sys.columns c ON c.object_id = ep.major_id AND c.column_id = ep.minor_id
                   WHERE ep.major_id = OBJECT_ID(N'dbo.rd_selfmade_detail')
                     AND ep.name = N'MS_Description' AND ep.class = 1
                     AND c.name = N'数量')
        THROW 51000, N'[selfmade-qty] 数量列缺中文注明', 1;

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH
PRINT N'[selfmade-qty] 自检通过';
GO
