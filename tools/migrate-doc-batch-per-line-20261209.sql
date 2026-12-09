-- =====================================================================================
-- migrate-doc-batch-per-line-20261209.sql — 批次台账**按明细行**登记(合单/多行不再只记首行)
--
-- 用户口径(2026-12-09):
--   「需要每一行都要登记台账。」
--
-- 背景(取证 tools/archive/_po-send-close-20261209/):
--   · 送料暂收单 SL-2026-12-0077 是**合单**(一行一张采购订单,共 3 张);
--   · yj_doc_batch 只登记了 1 行,source_form_no 记的是**第一张订单** YJ-20261127-02,
--     于是从 YJ-20261201-17 / YJ-20261125-02 的视角查台账一行都查不到 ⇒
--     BatchService.appendOrphanRows 用 form_flow_link 合成一行标 UNREGISTERED(前端「未登记台账」);
--   · 单张订单多行一起送的场合也一样:整单只有 1 行台账,明细行看不出各自登记。
--
-- 本脚本做的事(幂等 + 可重跑;整体一个事务,失败不留半成品):
--   A. yj_doc_batch 加列 source_line_key(来源**明细行键**,与 form_flow_link.source_line_key 同值),
--      并写 MS_Description(AGENTS.md §2.2);
--   B. **存量回填**:凡挂了占用链接的台账行,按 (来源单, 来源行键) 拆成多行
--      —— 原行保留「第一条链接那一组」并补 source_line_key / 数量;其余组各插一行(同批号/同去向单),
--      再把对应链接的 batch_id 指到新行(每张订单/每一行都能从台账里查到自己的那条);
--   C. 末尾自检:仍有「链接的 (来源单,行键) 找不到对应台账行」就 RAISERROR 回滚。
--
-- 执行:deploy/winrm/run_migrations.py migrate-doc-batch-per-line-20261209.sql(两账套各一次)
-- 回退:回填不可逆(已拆行)。DDL 回退 = 删列(不删行);数据整体回退只能从备份还原。
-- =====================================================================================
SET NOCOUNT ON;
SET XACT_ABORT ON;
GO

/* ══════════════════ A. 加列 + 中文注明 ══════════════════ */
IF COL_LENGTH(N'dbo.yj_doc_batch', N'source_line_key') IS NULL
    EXEC sp_executesql N'ALTER TABLE dbo.yj_doc_batch ADD source_line_key nvarchar(200) NULL;';
GO

IF NOT EXISTS (SELECT 1 FROM sys.extended_properties ep
               JOIN sys.columns c ON c.object_id = ep.major_id AND c.column_id = ep.minor_id
               WHERE ep.name = N'MS_Description' AND ep.class = 1
                 AND OBJECT_NAME(ep.major_id) = N'yj_doc_batch' AND c.name = N'source_line_key')
    EXEC sp_addextendedproperty N'MS_Description',
         N'来源明细行键(与 form_flow_link.source_line_key 同值):台账按「来源单 + 明细行」登记,一行一条',
         N'SCHEMA', N'dbo', N'TABLE', N'yj_doc_batch', N'COLUMN', N'source_line_key';
GO

/* ══════════════════ B. 存量回填(事务内,可重跑) ══════════════════ */
BEGIN TRY
    BEGIN TRAN;

    /* B0. 指向「已不存在的台账行」的占用:按 (来源单,行键,批号,去向单) 补建台账行并回指
       (测试账套有历史残留 —— 台账行被删但 form_flow_link.batch_id 还指着它) */
    IF OBJECT_ID(N'tempdb..#orph') IS NOT NULL DROP TABLE #orph;
    SELECT f.batch_id                    AS badId,
           f.source_panel_code           AS panel,
           f.source_form_no              AS src,
           ISNULL(f.source_line_key, N'') AS lk,
           ISNULL(f.batch_no, N'')       AS bno,
           f.target_panel_code           AS tgtP,
           f.target_form_no              AS tgtNo,
           CONVERT(decimal(18,4), SUM(COALESCE(f.linked_quantity, 0))) AS qty,
           MIN(f.id)                     AS minLink
    INTO #orph
    FROM form_flow_link f
    WHERE f.batch_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM dbo.yj_doc_batch d WHERE d.id = f.batch_id)
    GROUP BY f.batch_id, f.source_panel_code, f.source_form_no, ISNULL(f.source_line_key, N''),
             ISNULL(f.batch_no, N''), f.target_panel_code, f.target_form_no;

    DECLARE @oBad int, @oPanel nvarchar(100), @oSrc nvarchar(200), @oLk nvarchar(200),
            @oBno nvarchar(200), @oTgtP nvarchar(100), @oTgtNo nvarchar(200),
            @oQty decimal(18,4), @oSeq int, @oNew int, @oFixed int = 0;
    DECLARE cur0 CURSOR LOCAL FAST_FORWARD FOR
        SELECT badId, panel, src, lk, bno, tgtP, tgtNo, qty FROM #orph ORDER BY badId, minLink;
    OPEN cur0;
    FETCH NEXT FROM cur0 INTO @oBad, @oPanel, @oSrc, @oLk, @oBno, @oTgtP, @oTgtNo, @oQty;
    WHILE @@FETCH_STATUS = 0
    BEGIN
        SET @oSeq = ISNULL((SELECT MAX(batch_seq) FROM dbo.yj_doc_batch WITH (UPDLOCK, HOLDLOCK)
                             WHERE source_panel_code = @oPanel AND source_form_no = @oSrc), 0) + 1;
        WHILE EXISTS (SELECT 1 FROM dbo.yj_doc_batch
                       WHERE source_panel_code = @oPanel AND source_form_no = @oSrc
                         AND batch_seq = @oSeq AND status = N'ACTIVE')
            SET @oSeq = @oSeq + 1;

        INSERT INTO dbo.yj_doc_batch
            (source_panel_code, source_form_no, batch_seq, batch_no, batch_qty, status,
             target_panel_code, target_form_no, create_time, remark, source_line_key)
        VALUES (@oPanel, @oSrc, @oSeq, NULLIF(@oBno, N''), @oQty, N'ACTIVE',
                @oTgtP, @oTgtNo, SYSDATETIME(), N'按明细行拆分(2026-12-09)·补建孤儿占用', NULLIF(@oLk, N''));
        SET @oNew = CAST(SCOPE_IDENTITY() AS int);

        UPDATE f
           SET f.batch_id = @oNew
          FROM form_flow_link f
         WHERE f.batch_id = @oBad
           AND f.source_panel_code = @oPanel
           AND f.source_form_no = @oSrc
           AND ISNULL(f.source_line_key, N'') = @oLk
           AND ISNULL(f.batch_no, N'') = @oBno
           AND ISNULL(f.target_panel_code, N'') = ISNULL(@oTgtP, N'')
           AND ISNULL(f.target_form_no, N'') = ISNULL(@oTgtNo, N'');
        SET @oFixed = @oFixed + 1;

        FETCH NEXT FROM cur0 INTO @oBad, @oPanel, @oSrc, @oLk, @oBno, @oTgtP, @oTgtNo, @oQty;
    END
    CLOSE cur0; DEALLOCATE cur0;
    IF @oFixed > 0 PRINT N'[B0] 补建孤儿占用台账行 = ' + CAST(@oFixed AS nvarchar(10));

    IF OBJECT_ID(N'tempdb..#grp') IS NOT NULL DROP TABLE #grp;
    SELECT f.batch_id                     AS bid,
           f.source_form_no               AS src,
           ISNULL(f.source_line_key, N'') AS lk,
           CONVERT(decimal(18,4), SUM(COALESCE(f.linked_quantity, 0))) AS qty,
           MIN(f.id)                      AS minLink
    INTO #grp
    FROM form_flow_link f
    WHERE f.batch_id IS NOT NULL
    GROUP BY f.batch_id, f.source_form_no, ISNULL(f.source_line_key, N'');

    -- 要处理的组:所在批次有多组,或单组但与台账行登记的 (来源单,行键) 对不上
    IF OBJECT_ID(N'tempdb..#todo') IS NOT NULL DROP TABLE #todo;
    SELECT g.bid, g.src, g.lk, g.qty, g.minLink,
           ROW_NUMBER() OVER (PARTITION BY g.bid ORDER BY g.minLink) AS rn,
           (SELECT COUNT(*) FROM #grp x WHERE x.bid = g.bid)         AS grpCnt
    INTO #todo
    FROM #grp g
    WHERE (SELECT COUNT(*) FROM #grp x WHERE x.bid = g.bid) > 1
       OR EXISTS (SELECT 1 FROM dbo.yj_doc_batch d
                   WHERE d.id = g.bid
                     AND (d.source_form_no <> g.src
                          OR ISNULL(d.source_line_key, N'') <> g.lk));

    DECLARE @bid int, @src nvarchar(200), @lk nvarchar(200), @qty decimal(18,4),
            @rn int,
            @keepId int, @panel nvarchar(100), @bno nvarchar(200), @tgtP nvarchar(100),
            @tgtNo nvarchar(200), @st nvarchar(40), @by nvarchar(120), @ct datetime2,
            @rm nvarchar(800), @seq int, @newId int, @done int = 0, @reuse int;

    DECLARE cur CURSOR LOCAL FAST_FORWARD FOR
        SELECT bid, src, lk, qty, rn FROM #todo ORDER BY bid, rn;
    OPEN cur;
    FETCH NEXT FROM cur INTO @bid, @src, @lk, @qty, @rn;
    WHILE @@FETCH_STATUS = 0
    BEGIN
        SELECT @keepId = d.id, @panel = d.source_panel_code, @bno = d.batch_no,
               @tgtP = d.target_panel_code, @tgtNo = d.target_form_no, @st = d.status,
               @by = d.create_by, @ct = d.create_time, @rm = d.remark
          FROM dbo.yj_doc_batch d WHERE d.id = @bid;

        IF @keepId IS NULL
        BEGIN
            FETCH NEXT FROM cur INTO @bid, @src, @lk, @qty, @rn;
            CONTINUE;
        END

        -- 目标 (来源单) 下一个空闲 batch_seq:唯一索引 UX_yj_doc_batch_active
        -- 约束 (panel, 来源单, seq) WHERE status='ACTIVE',原行改来源单时也要重新落位
        SET @seq = ISNULL((SELECT MAX(batch_seq) FROM dbo.yj_doc_batch WITH (UPDLOCK, HOLDLOCK)
                            WHERE source_panel_code = @panel AND source_form_no = @src
                              AND id <> @bid), 0) + 1;
        WHILE EXISTS (SELECT 1 FROM dbo.yj_doc_batch
                       WHERE source_panel_code = @panel AND source_form_no = @src
                         AND batch_seq = @seq AND status = N'ACTIVE')
            SET @seq = @seq + 1;

        IF @rn = 1
        BEGIN
            -- 第一组:沿用原台账行(单据表头「批次键」存的就是它),补 (来源单,行键) + 数量
            UPDATE dbo.yj_doc_batch
               SET source_form_no  = @src,
                   batch_seq       = @seq,
                   source_line_key = NULLIF(@lk, N''),
                   batch_qty       = @qty
             WHERE id = @bid;
            SET @done = @done + 1;
        END
        ELSE
        BEGIN
            -- 其余组:若已有同一 (来源单,行键,批号,去向单) 的台账行则复用,否则插一行
            SET @reuse = NULL;
            SELECT TOP 1 @reuse = d.id
              FROM dbo.yj_doc_batch d
             WHERE d.source_panel_code = @panel
               AND d.source_form_no = @src
               AND ISNULL(d.source_line_key, N'') = @lk
               AND ISNULL(d.batch_no, N'') = ISNULL(@bno, N'')
               AND ISNULL(d.target_form_no, N'') = ISNULL(@tgtNo, N'')
             ORDER BY d.id;

            IF @reuse IS NULL
            BEGIN
                INSERT INTO dbo.yj_doc_batch
                    (source_panel_code, source_form_no, batch_seq, batch_no, batch_qty, status,
                     target_panel_code, target_form_no, create_by, create_time, remark, source_line_key)
                VALUES (@panel, @src, @seq, @bno, @qty, @st,
                        @tgtP, @tgtNo, @by, ISNULL(@ct, SYSDATETIME()),
                        N'按明细行拆分(2026-12-09)', NULLIF(@lk, N''));
                SET @newId = CAST(SCOPE_IDENTITY() AS int);
            END
            ELSE
                SET @newId = @reuse;

            UPDATE f
               SET f.batch_id = @newId
              FROM form_flow_link f
             WHERE f.batch_id = @bid
               AND f.source_form_no = @src
               AND ISNULL(f.source_line_key, N'') = @lk;
            SET @done = @done + 1;
        END

        FETCH NEXT FROM cur INTO @bid, @src, @lk, @qty, @rn;
    END
    CLOSE cur; DEALLOCATE cur;

    /* C. 自检:每条占用都能在台账里找到自己的行 */
    IF EXISTS (
        SELECT 1 FROM form_flow_link f
         WHERE f.batch_id IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM dbo.yj_doc_batch d
                            WHERE d.id = f.batch_id
                              AND d.source_form_no = f.source_form_no
                              AND ISNULL(d.source_line_key, N'') = ISNULL(f.source_line_key, N'')))
        RAISERROR(N'[自检失败] 仍有占用链接的 (来源单,行键) 在台账里找不到对应行 —— 已回滚', 16, 1);

    COMMIT;
    PRINT N'[通过] 批次台账已按明细行登记;本次处理组数 = ' + CAST(@done AS nvarchar(20));
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK;
    THROW;
END CATCH
GO

PRINT N'=== yj_doc_batch: 行数 / 有行键的行数 / 批号数 ===';
SELECT COUNT(*) AS 行数,
       SUM(CASE WHEN source_line_key IS NOT NULL THEN 1 ELSE 0 END) AS 已有行键,
       COUNT(DISTINCT batch_no) AS 批号数
  FROM dbo.yj_doc_batch;
GO
