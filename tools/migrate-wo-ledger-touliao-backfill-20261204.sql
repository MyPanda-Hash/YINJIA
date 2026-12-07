/* migrate-wo-ledger-touliao-backfill-20261204.sql(2026-12-04)
 *
 * 背景(用户 2026-12-04 拍板口径「补 463 行台账」+「存在后面工序的就补上投料的数量」):
 *   2026-12-02 11:50~11:56 有人在工艺路线界面把 5 条路线加上了**首道「投料」**并重审;
 *   而工单的预排台账 `wo_process_line` 是**排产当时**按路线生成的(见
 *   ProcessTaskService.ensureLedgerForWorkOrder),不会追认后来新加的工序 ⇒
 *   全库 463 条在制工单行的台账都缺「投料」行,于是按量流转下「成型」的可加工量
 *   = 投料已审报工 = 0,现场在 MES 里报不了成型(详见 docs/development/手机端工序报工-按路线列工序-20261204.md)。
 *
 * 本脚本 = **只补数据,不改代码/不改路线**,两步:
 *   ① 台账:对「路线首道是投料 + 已有预排台账 + 台账里还没有投料 + 仍在制」的工单行——
 *      a. 既有各道的 `工序序` 统一 +1(为投料腾出第 1 道,保持"工序序 = 第几道"的既有口径);
 *      b. 插入一行「投料」台账:工序序=1、状态=已落实(首道口径,与 ensureLedgerForWorkOrder 一致)、
 *         计划数量 = 排产数量 × 该道换算率、计划/实际生产线留空、落实时间留空。
 *   ② 报工:**后道已经有已审报工**的那些单,追加一条**已审的「投料」报工**(scjl,`wgzt='Y'`)——
 *      数量 = 下游各道已报量折成品的最大值(封顶排产数量)× 投料换算率。
 *      为什么必须补 scjl:可加工量读的是 **scjl 已审报工**(`WoInspGate.reportedQty` → `SUM(scjl.sl)`,
 *      `wgzt='Y'`),改台账数量不影响它 ⇒ 只补台账的话,已开过工的单仍会卡在「成型 可报 0」。
 *      口径与代价(用户 2026-12-04 明确选择):
 *        · 这条报工**没有报工单号**(与参考库直写同形),靠 `asp_user1=迁移标记` + 报工时间识别;
 *        · 已在用 `工单行号`/`gd_id` 双锚定,保证 `reportedQty` 一定归属到本行(事务内自检不通过就整体回滚);
 *        · 计件字段 gs/gz 不给值(= 0),不产生工资。
 *
 * 口径与边界:
 *   · 只认「投料 = 该路线**最小加工顺序**」的路线(即投料确实是首道);投料在中间/末尾的路线不动。
 *   · 只补**在制**行(台账至少一道状态不是「已完工」);已全部完工的行不动。
 *   · 只补**已行级排产**(台账 `工单行id` 锚到本行)的行;整单级(NULL 行id)台账不动。
 *   · 下游一条已审报工都没有的单:**不补报工**(投料 done=0),由现场按新口径先报一笔投料;
 *     这就是用户口径「存在后面工序的就补上投料的数量」的另一半。
 *   · 幂等:候选集自带「台账无投料行」+「无投料报工」条件 ⇒ 重跑 0 行;台账与报工同一事务,失败整体回滚。
 *   · 两账套都执行(正式先、测试后);本库没有"首道投料"的路线时打印 [SKIP] 0 行。
 */
SET NOCOUNT ON;
GO
PRINT N'== migrate-wo-ledger-touliao-backfill-20261204 == ' + DB_NAME();
GO

/* 注:RAISERROR 的替换参数只接受变量/常量,不能直接写 DB_NAME()(会报 syntax near 'DB_NAME') */
DECLARE @db sysname = DB_NAME();

IF OBJECT_ID(N'dbo.wo_process_line', N'U') IS NULL
   OR OBJECT_ID(N'dbo.bs_route', N'U') IS NULL
   OR OBJECT_ID(N'dbo.plang', N'U') IS NULL
   OR OBJECT_ID(N'dbo.scjl', N'U') IS NULL
BEGIN
    RAISERROR(N'[SKIP] %s 缺 wo_process_line / bs_route / plang / scjl,跳过(结构陈旧的库请按测试库重建流程处理)', 10, 1, @db);
END
ELSE
BEGIN
    /* ── 诊断:首道投料的路线数 + 首序并列(加工顺序重复)提醒 ───────────────────── */
    DECLARE @routes int = (
        SELECT COUNT(DISTINCT f.工艺路线编码)
          FROM (SELECT 工艺路线编码, MIN(ISNULL(加工顺序, 999)) AS 首序
                  FROM dbo.bs_route
                 WHERE ISNULL(asp_cancel, 'N') <> 'Y' AND ISNULL(工序名称, N'') <> N''
                 GROUP BY 工艺路线编码) f
          JOIN dbo.bs_route r
            ON r.工艺路线编码 = f.工艺路线编码 AND ISNULL(r.asp_cancel, 'N') <> 'Y'
           AND r.工序名称 = N'投料' AND ISNULL(r.加工顺序, 999) = f.首序);
    PRINT N'首道为「投料」的路线数 = ' + CAST(@routes AS nvarchar(10));

    DECLARE @tieRoutes int = (
        SELECT COUNT(*) FROM (
            SELECT 工艺路线编码, MIN(ISNULL(加工顺序, 999)) AS 首序
              FROM dbo.bs_route
             WHERE ISNULL(asp_cancel, 'N') <> 'Y' AND ISNULL(工序名称, N'') <> N''
             GROUP BY 工艺路线编码
            HAVING SUM(CASE WHEN 工序名称 = N'投料' THEN 1 ELSE 0 END) > 0) f
          JOIN (SELECT 工艺路线编码, ISNULL(加工顺序, 999) AS 序, COUNT(*) AS n
                  FROM dbo.bs_route
                 WHERE ISNULL(asp_cancel, 'N') <> 'Y' AND ISNULL(工序名称, N'') <> N''
                 GROUP BY 工艺路线编码, ISNULL(加工顺序, 999)) t
            ON t.工艺路线编码 = f.工艺路线编码 AND t.序 = f.首序 AND t.n > 1);
    IF @tieRoutes > 0
        PRINT N'[WARN] 有 ' + CAST(@tieRoutes AS nvarchar(10))
            + N' 条路线的首道加工顺序与其它工序并列(加工顺序未后移);台账按「投料=第1道」补,路线侧请另行确认';

    IF @routes = 0
    BEGIN
        /* 用 RAISERROR(severity 10)而不是 PRINT:PRINT 在 DbSync 里不可见,现场看不到"为什么 0 行" */
        RAISERROR(N'[SKIP] %s 没有首道「投料」的工艺路线 ⇒ 无需补台账(0 行)', 10, 1, @db);
    END
    ELSE
    BEGIN
        /* ── A. 候选:在制 + 行级台账 + 缺投料且投料是首道 ─────────────────────── */
        DECLARE @cand TABLE (
            行id     bigint PRIMARY KEY,
            工单号   nvarchar(50),
            路线     nvarchar(50),
            排产数量 float,
            投料率   decimal(18, 4),
            工序行号 int,
            pc_id    bigint,
            dm       nvarchar(50),
            mc       nvarchar(250),
            gg       nvarchar(250),
            jldw     nvarchar(8),
            khdm     nvarchar(50),
            od_no    nvarchar(50),
            od_xc    float,
            批次号   nvarchar(30)
        );

        ;WITH firstOp AS (
            SELECT 工艺路线编码, MIN(ISNULL(加工顺序, 999)) AS 首序
              FROM dbo.bs_route
             WHERE ISNULL(asp_cancel, 'N') <> 'Y' AND ISNULL(工序名称, N'') <> N''
             GROUP BY 工艺路线编码
        )
        INSERT INTO @cand (行id, 工单号, 路线, 排产数量, 投料率, 工序行号, pc_id,
                           dm, mc, gg, jldw, khdm, od_no, od_xc, 批次号)
        SELECT p.id, p.pl_no, p.[工艺路线], ISNULL(p.pl_sl, 0),
               ISNULL((SELECT MAX(ISNULL(r.换算率, 1)) FROM dbo.bs_route r
                        WHERE r.工艺路线编码 = p.[工艺路线] AND r.工序名称 = N'投料'
                          AND ISNULL(r.asp_cancel, 'N') <> 'Y'), 1),
               p.pl_xc,
               (SELECT TOP 1 pc.id FROM dbo.plang_pc pc
                 WHERE pc.plang_id = p.id AND ISNULL(pc.asp_cancel, 'N') <> 'Y'
                   AND ISNULL(pc.scx, N'') <> N'' ORDER BY pc.id),
               p.dm, p.mc, p.gg, p.jldw, p.khdm, p.od_no, p.od_xc, p.批次号
          FROM dbo.plang p
          JOIN firstOp f ON f.工艺路线编码 = p.[工艺路线]
         WHERE ISNULL(p.asp_cancel, 'N') <> 'Y'
           AND ISNULL(p.pl_sl, 0) > 0
           AND EXISTS (SELECT 1 FROM dbo.bs_route r
                        WHERE r.工艺路线编码 = p.[工艺路线] AND r.工序名称 = N'投料'
                          AND ISNULL(r.asp_cancel, 'N') <> 'Y' AND ISNULL(r.加工顺序, 999) = f.首序)
           AND EXISTS (SELECT 1 FROM dbo.wo_process_line w
                        WHERE w.工单行id = p.id AND ISNULL(w.asp_cancel, 'N') <> 'Y')
           AND EXISTS (SELECT 1 FROM dbo.wo_process_line w
                        WHERE w.工单行id = p.id AND ISNULL(w.asp_cancel, 'N') <> 'Y'
                          AND ISNULL(w.状态, N'') <> N'已完工')
           AND NOT EXISTS (SELECT 1 FROM dbo.wo_process_line w
                        WHERE w.工单行id = p.id AND w.工序 = N'投料' AND ISNULL(w.asp_cancel, 'N') <> 'Y');

        DECLARE @n int = (SELECT COUNT(*) FROM @cand);
        PRINT N'待补「投料」台账的在制工单行 = ' + CAST(@n AS nvarchar(10));

        /* ── B. 下游已报量(折成品) = 各道已审报工 / 该道换算率,取最大值 ─────────── */
        /* 锚定口径与 WoInspGate.reportedQty 一致:① gd_id→plang_pc.plang_id ② 工单行号 ③ 批次(非空) */
        DECLARE @rpt TABLE (
            行id     bigint PRIMARY KEY,
            工单号   nvarchar(50),
            工序行号 int,
            pc_id    bigint,
            数量     decimal(18, 4),
            dm       nvarchar(50),
            mc       nvarchar(250),
            gg       nvarchar(250),
            jldw     nvarchar(8),
            pl_sl    float,
            khdm     nvarchar(50),
            od_no    nvarchar(50),
            od_xc    float,
            批次号   nvarchar(30)
        );

        INSERT INTO @rpt (行id, 工单号, 工序行号, pc_id, 数量, dm, mc, gg, jldw, pl_sl, khdm, od_no, od_xc, 批次号)
        SELECT c.行id, c.工单号, c.工序行号, c.pc_id,
               CAST((CASE WHEN d.下游折成品 > c.排产数量 THEN c.排产数量 ELSE d.下游折成品 END)
                    * c.投料率 AS decimal(18, 4)),
               c.dm, c.mc, c.gg, c.jldw, c.排产数量, c.khdm, c.od_no, c.od_xc, c.批次号
          FROM @cand c
          CROSS APPLY (
              /* 先用派生表把"每道已报量折成品"算成一列,再 MAX —— 直接 MAX((子查询)/率) 会报
                 「Cannot perform an aggregate function on an expression containing ... a subquery」 */
              SELECT MAX(x.折成品) AS 下游折成品
                FROM (SELECT (SELECT ISNULL(SUM(ISNULL(s.sl, 0)), 0)
                                FROM dbo.scjl s
                                LEFT JOIN dbo.plang_pc pcx ON pcx.id = s.gd_id
                               WHERE s.gldh = c.工单号 AND s.gxdm = r.工序名称
                                 AND ISNULL(s.wgzt, 'N') = 'Y'
                                 AND ISNULL(s.asp_cancel, 'N') <> 'Y'
                                 AND (pcx.plang_id = c.行id
                                      OR (ISNULL(c.工序行号, 0) > 0 AND ISNULL(s.工单行号, 0) = c.工序行号)
                                      OR (ISNULL(s.gd_id, 0) = 0 AND ISNULL(c.批次号, N'') <> N''
                                          AND s.批次号 = c.批次号)))
                             / CASE WHEN ISNULL(r.换算率, 0) <= 0 THEN 1 ELSE r.换算率 END AS 折成品
                        FROM dbo.bs_route r
                       WHERE r.工艺路线编码 = c.路线 AND ISNULL(r.asp_cancel, 'N') <> 'Y'
                         AND ISNULL(r.工序名称, N'') <> N'' AND r.工序名称 <> N'投料') x
          ) d
         WHERE ISNULL(d.下游折成品, 0) > 0
           /* 已经补过/已有投料报工的行不再插第二条(台账已由 ① 单独处理,两条互不依赖) */
           AND NOT EXISTS (SELECT 1 FROM dbo.scjl s
                            WHERE s.gldh = c.工单号 AND s.gxdm = N'投料'
                              AND ISNULL(s.asp_cancel, 'N') <> 'Y'
                              AND ((ISNULL(c.工序行号, 0) > 0 AND ISNULL(s.工单行号, 0) = c.工序行号)
                                   OR s.gd_id = c.pc_id));

        DECLARE @rn int = (SELECT COUNT(*) FROM @rpt);
        PRINT N'其中下游已有已审报工、需补投料报工的行 = ' + CAST(@rn AS nvarchar(10));


        DECLARE @fail nvarchar(1000) = N'';

        IF @n > 0
        BEGIN
            BEGIN TRY
                BEGIN TRANSACTION;

                /* ①a 工序序后移:为投料腾出第 1 道(只动候选行的未作废台账) */
                UPDATE w
                   SET w.工序序 = ISNULL(w.工序序, 0) + 1,
                       w.asp_user2 = N'mig-touliao-20261204',
                       w.asp_time2 = GETDATE()
                  FROM dbo.wo_process_line w
                  JOIN @cand c ON c.行id = w.工单行id
                 WHERE ISNULL(w.asp_cancel, 'N') <> 'Y';

                /* ①b 插入投料台账:序1 / 已落实 / 计划数量 = 排产数量 × 换算率 / 线别与时间留空 */
                INSERT INTO dbo.wo_process_line (工单号, 工单行id, 工序, 工序序, 计划生产线, 实际生产线,
                                                 计划数量, 状态, 落实时间, 备注, asp_cancel, asp_user1, asp_time1)
                SELECT c.工单号, c.行id, N'投料', 1, NULL, NULL,
                       CAST(c.排产数量 * c.投料率 AS decimal(18, 4)), N'已落实', NULL,
                       N'补建:2026-12-02 路线新增首道「投料」,存量在制台账追认(2026-12-04)',
                       N'N', N'mig-touliao-20261204', GETDATE()
                  FROM @cand c;

                /* ② 补投料**已审报工**(只给下游已报过工的单):数量 = 下游折成品最大值(封顶排产)× 投料换算率
                   为什么没有报工单号:这是历史补数,不是走报工流程产生的;用 asp_user1 标记 + 报工时间识别,
                   锚定用 工单行号 + gd_id(=plang_pc.id),保证 WoInspGate.reportedQty 能归到本行。 */
                INSERT INTO dbo.scjl (comm, sc_no, wzdm, mc, gg, jldw, sc_date, ywman, gldh, gd_id, gxdm, sl,
                                      wgzt, wgsj, scx, scxmc, tm, delmark, pl_sl, khdm, od_no, od_xc,
                                      jc_no, 批次号, 工单行号, asp_cancel, asp_user1, asp_time1, asp_user2, asp_time2)
                SELECT N'0', N'', r.dm, r.mc, r.gg, r.jldw, CAST(GETDATE() AS date), N'系统管理员',
                       r.工单号, r.pc_id, N'投料', r.数量,
                       'Y', GETDATE(), NULL, NULL, r.工单号, 0, r.pl_sl, r.khdm, r.od_no, r.od_xc,
                       N'迁移补建投料', r.批次号, r.工序行号,
                       'N', N'mig-touliao-20261204', GETDATE(), N'mig-touliao-20261204', GETDATE()
                  FROM @rpt r;

                /* ③ 事务内自检:任一不合格 ⇒ 抛错,由 CATCH 整体回滚(不留"序后移了但没投料/报工挂不上"的半套数据) */
                DECLARE @stillMissing int = (SELECT COUNT(*) FROM @cand c
                    WHERE NOT EXISTS (SELECT 1 FROM dbo.wo_process_line w
                                       WHERE w.工单行id = c.行id AND w.工序 = N'投料'
                                         AND ISNULL(w.asp_cancel, 'N') <> 'Y'));
                IF @stillMissing > 0
                    SET @fail = @fail + N'候选行仍缺投料台账 ' + CAST(@stillMissing AS nvarchar(10)) + N' ';

                DECLARE @badOrder int = (SELECT COUNT(*) FROM @cand c
                    JOIN dbo.wo_process_line w ON w.工单行id = c.行id AND ISNULL(w.asp_cancel, 'N') <> 'Y'
                    WHERE w.工序 = N'投料'
                      AND (ISNULL(w.工序序, 0) <> 1 OR ISNULL(w.状态, N'') <> N'已落实'
                           OR ISNULL(w.计划数量, 0) <= 0));
                IF @badOrder > 0
                    SET @fail = @fail + N'投料台账序/状态/数量不对 ' + CAST(@badOrder AS nvarchar(10)) + N' ';

                DECLARE @dupSeq int = (SELECT COUNT(*) FROM (
                    SELECT w.工单行id, w.工序序
                      FROM dbo.wo_process_line w JOIN @cand c ON c.行id = w.工单行id
                     WHERE ISNULL(w.asp_cancel, 'N') <> 'Y'
                     GROUP BY w.工单行id, w.工序序
                    HAVING COUNT(*) > 1) d);
                IF @dupSeq > 0
                    SET @fail = @fail + N'工序序重复 ' + CAST(@dupSeq AS nvarchar(10)) + N' 组 ';

                /* 投料报工必须能被 reportedQty 归属到本行:按 ①gd_id→plang_id ②工单行号 重算,数量要对得上 */
                DECLARE @rptBad int = (SELECT COUNT(*) FROM @rpt r
                    WHERE ABS((SELECT ISNULL(SUM(ISNULL(s.sl, 0)), 0)
                                 FROM dbo.scjl s LEFT JOIN dbo.plang_pc pcx ON pcx.id = s.gd_id
                                WHERE s.gldh = r.工单号 AND s.gxdm = N'投料'
                                  AND ISNULL(s.wgzt, 'N') = 'Y' AND ISNULL(s.asp_cancel, 'N') <> 'Y'
                                  AND (pcx.plang_id = r.行id
                                       OR (ISNULL(r.工序行号, 0) > 0 AND ISNULL(s.工单行号, 0) = r.工序行号)))
                        - r.数量) > 0.001);
                IF @rptBad > 0
                    SET @fail = @fail + N'投料报工归属/数量对不上 ' + CAST(@rptBad AS nvarchar(10)) + N' 行 ';

                /* 已完工行不应被本脚本加上投料(防"结案前的单又被显示成在制") */
                DECLARE @touchedDone int = (SELECT COUNT(*) FROM dbo.plang p
                    JOIN dbo.wo_process_line w ON w.工单行id = p.id AND w.工序 = N'投料'
                         AND w.asp_user1 = N'mig-touliao-20261204' AND ISNULL(w.asp_cancel, 'N') <> 'Y'
                    WHERE ISNULL(p.asp_cancel, 'N') <> 'Y'
                      AND NOT EXISTS (SELECT 1 FROM dbo.wo_process_line x
                                       WHERE x.工单行id = p.id AND ISNULL(x.asp_cancel, 'N') <> 'Y'
                                         AND ISNULL(x.状态, N'') <> N'已完工'));
                IF @touchedDone > 0
                    SET @fail = @fail + N'误补已完工行 ' + CAST(@touchedDone AS nvarchar(10)) + N' ';

                IF @fail <> N''
                    RAISERROR(N'[FAIL] %s 自检未通过,整体回滚:%s', 16, 1, @db, @fail);

                COMMIT TRANSACTION;
            END TRY
            BEGIN CATCH
                IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
                THROW;
            END CATCH;
        END
        ELSE
        BEGIN
            RAISERROR(N'[SKIP] %s 没有需要补的行(已补齐 / 本库无在制投料路线)', 10, 1, @db);
        END

        /* ④ 结果(走到这里 = 自检通过;补的行数写进同一条消息,便于现场与 463 对账) */
        DECLARE @note nvarchar(200) = N'';
        IF @tieRoutes > 0
            SET @note = N' [WARN] ' + CAST(@tieRoutes AS nvarchar(10)) + N' 条路线首序并列,请确认路线加工顺序';

        RAISERROR(N'[PASS] %s 投料台账已就绪(首道投料路线 %d / 候选台账 %d / 其中补投料报工 %d)%s', 10, 1,
                  @db, @routes, @n, @rn, @note);
    END
END
GO
