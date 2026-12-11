/* ============================================================
   migrate-wo-pick-stale-qty-20261211.sql — 清掉「作废回退后残留的本次数量」

   ------------------------------------------------------------
   ★ 背景(用户 2026-12-11 报障)
   ------------------------------------------------------------
   电脑端「删除」一张手机扫码生成的生产领料单(出库单)后:
     · 领料台账 wo_pick_doc 被正确重开(状态回「未完成」、预留的领料单号被释放);
     · 但 wo_pick_line.实领数量(= 手机单据页的「本次」)还是作废前填的那个数
       ⇒ 手机端照样显示「已领 50」,而且不用重新扫码就能再次提交同一批量。

   代码侧已修(tools/ 之外):WoPickRoundService.onVoid → WoPickDocService.clearPickedQty,
   以后作废/删除回退会顺手把「本次」清零。**本脚本只清已经残留的那几条**。

   ------------------------------------------------------------
   ★ 判据(只认"作废回退留下的残留",不碰现场正在填的单)
   ------------------------------------------------------------
     ① 台账 状态 = '未完成';
     ② 台账 领料单号 为空 —— 生单时号是从号池**预留**的,只有「作废回退」会把它释放,
        现场正常在填的组装批次一定带着号,所以这一条能把两边分开;
     ③ 领料类型 = '组装' —— 混料多轮的「本次」提交时就已清零,累计量在 `已提交数量` 上,
        不需要也不应该在这里动(它可能有下一轮刚输入、还没提交的数量);
     ④ 该行 实领数量 <> 0。

   幂等:反复执行结果一致(清过一次之后就 0 行匹配)。两账套都执行,已登记 tools/db-migrations.txt。
   ============================================================ */
SET NOCOUNT ON;
GO
IF DB_NAME() = N'master' USE HSDZ_MES;
GO
DECLARE @before INT = (SELECT COUNT(*) FROM dbo.wo_pick_line x
                        JOIN dbo.wo_pick_doc d ON d.id = x.单头id
                       WHERE d.状态 = N'未完成' AND ISNULL(d.领料类型, N'组装') = N'组装'
                         AND (d.领料单号 IS NULL OR LTRIM(RTRIM(d.领料单号)) = N'')
                         AND ISNULL(x.实领数量, 0) <> 0);

UPDATE x
   SET x.实领数量 = 0,
       x.asp_time2 = SYSDATETIME()
  FROM dbo.wo_pick_line x
  JOIN dbo.wo_pick_doc d ON d.id = x.单头id
 WHERE d.状态 = N'未完成'
   AND ISNULL(d.领料类型, N'组装') = N'组装'
   AND (d.领料单号 IS NULL OR LTRIM(RTRIM(d.领料单号)) = N'')
   AND ISNULL(x.实领数量, 0) <> 0;

DECLARE @after INT = (SELECT COUNT(*) FROM dbo.wo_pick_line x
                       JOIN dbo.wo_pick_doc d ON d.id = x.单头id
                      WHERE d.状态 = N'未完成' AND ISNULL(d.领料类型, N'组装') = N'组装'
                        AND (d.领料单号 IS NULL OR LTRIM(RTRIM(d.领料单号)) = N'')
                        AND ISNULL(x.实领数量, 0) <> 0);

PRINT CONCAT(N'[wo-pick-stale-qty] 清理前=', @before, N' 行, 清理后=', @after, N' 行(库:', DB_NAME(), N')');
IF @after <> 0
    RAISERROR(N'清理后仍有残留(应为 0),请人工核对 wo_pick_line', 16, 1);
GO
