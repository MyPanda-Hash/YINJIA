/* ============================================================
   migrate-wol-replenish-perm-20261209.sql — 2026-12-09
   生产工单页动作词 replenish(补工单)+ 授权

   用户口径:「当前生产工单最后一个工序完成后产生的产成品入库单和当前的这个生产工单需求量
   不对应的时候,需要能增加一个补工单的功能,相当于新建一个工单补充这个工单量」。

   ⇒ 代码侧:
      · PagePanelRegistry.WORK_ORDER_LIST_ACTIONS 增 {"replenish","补工单"};
      · PanelPermissionService 覆盖映射 WORK_ORDER_LIST|补工单 → {"replenish"};
      · 后端 POST /px/workOrderList/replenishPreview、/replenish 按该词鉴权;
      · 前端生产工单页工具栏「补工单」按钮按 canDo('replenish') 显隐。
   本脚本只补授权(零 DDL):
      给**已授 split(切单)** 的角色补 replenish —— 补工单与切单同属「调整工单数量」的计划动作,
      能切单的计划员才补欠产;不给「只能看」的角色发写权。
      管理员恒有权(is_admin 旁路),不受本脚本影响。

   幂等可重跑;两账套均执行(先正式、后测试)。
   ============================================================ */
SET NOCOUNT ON;
GO
UPDATE rp
   SET rp.perms = rp.perms + N',replenish'
  FROM dbo.yj_role_panel rp
 WHERE rp.panel_code = N'WORK_ORDER_LIST'
   AND ISNULL(rp.perms, N'') LIKE N'%split%'
   AND ISNULL(rp.perms, N'') NOT LIKE N'%replenish%';
GO
-- 自检:有 split 授权的行必须都已补 replenish
DECLARE @bad int = 0;
IF EXISTS (SELECT 1 FROM dbo.yj_role_panel
            WHERE panel_code = N'WORK_ORDER_LIST'
              AND ISNULL(perms,N'') LIKE N'%split%'
              AND ISNULL(perms,N'') NOT LIKE N'%replenish%') SET @bad = @bad + 1;
IF @bad > 0 RAISERROR(N'生产工单补工单权(replenish)自检失败:仍有 split 行缺 replenish', 16, 1);
ELSE PRINT N'生产工单页 replenish(补工单)授权就绪';
GO
