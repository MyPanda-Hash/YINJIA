/* migrate-plang-ja-guard-replenish-20261209.sql(2026-12-09):结案守卫触发器纳入「补产」
 *
 * 背景(2026-12-09 用户口径):生产工单最后一道工序完成后,产成品入库与需求数量不对应(欠产)时,
 *   要能建「补工单」补这个量;原单数量不动,原单结案口径扩成「入库 + 补产计划量 ≥ 排产」
 *   (PlangClose.closed / ProcessTaskService.syncCloseState / 手工结案 三处已同源)。
 *
 * 为什么必须改触发器:2026-10-20 的 trg_plang_ja_guard 会在**同一事务里**把
 *   「ja='Y' 且 入库 < 排产」的行静默改回 N —— 欠产行就算按新口径结案,也会被触发器打回,
 *   接口却返回成功(实测:手工结案 200、yj_usage_log 有「结案」、plang.ja 仍是 N)。
 *   触发器判据必须与 PlangClose **同一份**,否则新功能在库层被焊死。
 *
 * 新判据(只多一条「补产」分支,其余完全不变):
 *   违规 = ja∈(T,Y) 且 NOT(排产>0 且 (入库 ≥ 排产 或 入库 + 补产计划量 ≥ 排产))
 *          且 工单号 NOT LIKE 'GD2608%'
 *   补产计划量 = 未作废补工单([是否补工单]='Y' 且 [补工单来源行id]=本行 id)的 pl_sl 合计。
 *
 * 幂等:CREATE OR ALTER,可重跑;两账套均执行。
 * 回滚:重跑 migrate-plang-ja-guard-trigger-20261020.sql 即恢复旧判据。
 */
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF OBJECT_ID(N'dbo.plang', N'U') IS NULL
BEGIN
    PRINT N'[跳过] 无 plang 表';
    RETURN;
END
IF COL_LENGTH('plang', N'是否补工单') IS NULL OR COL_LENGTH('plang', N'补工单来源行id') IS NULL
BEGIN
    RAISERROR(N'plang 补工单三列缺失:请先跑 migrate-plang-replenish-cols-20261209.sql', 16, 1);
    RETURN;
END
GO

CREATE OR ALTER TRIGGER dbo.trg_plang_ja_guard
ON dbo.plang
AFTER INSERT, UPDATE
AS
BEGIN
    SET NOCOUNT ON;

    IF TRIGGER_NESTLEVEL() > 1 RETURN;

    UPDATE p
       SET p.ja = N'N'
      FROM dbo.plang p
      JOIN inserted i ON i.id = p.id
     WHERE ISNULL(p.ja, 'N') IN (N'T', N'Y')
       AND p.pl_no NOT LIKE N'GD2608%'
       AND NOT (
             (ISNULL(p.pl_sl, 0) > 0 AND ISNULL(p.rk_sl, 0) >= ISNULL(p.pl_sl, 0))
             -- 2026-12-09:欠产行建了补工单后,「入库 + 补产计划量 ≥ 排产」也算闭环
             OR (ISNULL(p.pl_sl, 0) > 0 AND ISNULL(p.rk_sl, 0) + (
                   SELECT ISNULL(SUM(rc.pl_sl), 0) FROM dbo.plang rc
                    WHERE ISNULL(rc.[是否补工单], N'N') = N'Y'
                      AND rc.[补工单来源行id] = p.id
                      AND ISNULL(rc.asp_cancel, 'N') <> 'Y'
                 ) >= ISNULL(p.pl_sl, 0))
           );
END
GO

IF OBJECT_ID(N'dbo.trg_plang_ja_guard', N'TR') IS NOT NULL
    PRINT N'[PASS] trg_plang_ja_guard 已按补产口径更新'
ELSE
    RAISERROR(N'trg_plang_ja_guard 未创建', 16, 1);
GO
