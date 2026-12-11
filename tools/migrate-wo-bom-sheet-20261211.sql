/* ============================================================================
 * migrate-wo-bom-sheet-20261211.sql —— 工单物料表(页面级虚拟面板 WO_BOM_SHEET)
 * ----------------------------------------------------------------------------
 * 方案:docs/plans/2026-12-11-工单物料表扫码与打印-实施方案.md
 * 契约:docs/development/工单物料表扫码与打印-20261211.md
 *
 * 一个工单行(工单号 + 行号)出两张 A4 纵向物料表:
 *   · 组装物料表 —— 该产品在页面显示的直属组装用料(临时工单 wo_bom 优先 → 产品标准组装 BOM 兜底);
 *   · 混料物料表 —— 组装 BOM 里 `**TB` 直属半成品 → 该半成品的《混料物料清单》。
 * 手机端「手机扫码 → 工单物料表」扫工单码打纸(车间打印电脑出纸),
 * 电脑端「生产计划 → 工单物料表」查行、切页签、本机出纸。
 *
 * 本页**不是** yj_panel 单据面板(没有自己的表、不写任何业务数据):
 *   · 取数 GET /api/px/woBomSheet/lines|preview(只读工单 plang 与两份清单);
 *   · 打印 POST /api/px/woBomSheet/print(**唯一写动作**:写打印任务 yj_print_task,
 *     手机走站点队列、电脑回纸面给浏览器;不碰工单/清单/领料单/库存);
 *   · 面板定义在代码里:PagePanelRegistry.WO_BOM_SHEET(动作 view/query/print);
 *   · 授权照旧落 yj_role_panel;权限矩阵条目由 SysAdminController 从 PagePanelRegistry.ALL 注入;
 *   · 导航菜单在前端 hardcode(menus.js 两条入口),本脚本不碰 yj_menu_node。
 *
 * 因此本脚本只做两件事:
 *   A. 授权:凡是**已能查看生产工单(WORK_ORDER_LIST)**的角色 + 管理员,
 *      补授 WO_BOM_SHEET 的 view,query,print —— 能看工单的人就该能打这张工单的物料表;
 *      不补授会让老账号上线后菜单消失、接口 403,而管理员并不知道要重新勾。
 *      ⚠ 按**角色**整批补,不写死 role_id(2026-11-06 教训:role_id 两账套不同)。
 *   B. 面板名译名(yj_translation scope='panel'),至少 en;AGENTS.md 多语言强制规范。
 *      打印类型名(组装物料表 / 混料物料表)在「自动打印」页按 tt() 显示,词条在前端
 *      i18n/locales/{en,ja}.js 的 biz 段,不落 yj_translation。
 *
 * 幂等:已存在的授权行只**补齐缺词**(不覆盖人工调整);译名 NOT EXISTS;重复执行 0 行变更。
 * 两账套(HSDZ_MES / HSDZ_MES_TEST)都要执行。末尾自检不符即 RAISERROR。
 * ========================================================================== */
SET NOCOUNT ON;
GO

/* ---------- A. 授权:能看生产工单的角色 + 管理员 ---------- */
INSERT INTO yj_role_panel (role_id, panel_code, perms, can_approve)
SELECT r.id, N'WO_BOM_SHEET', N'view,query,print', 'N'
  FROM yj_role r
 WHERE NOT EXISTS (SELECT 1 FROM yj_role_panel x
                    WHERE x.role_id = r.id AND x.panel_code = N'WO_BOM_SHEET')
   AND (r.is_admin = 'Y'
        OR EXISTS (SELECT 1 FROM yj_role_panel s
                    WHERE s.role_id = r.id
                      AND s.panel_code = N'WORK_ORDER_LIST'
                      AND s.perms LIKE '%view%'));
PRINT N'[授权] WO_BOM_SHEET 新增 ' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 个角色(view,query,print)';
GO

/* 已存在的授权行补齐缺词:缺 view / query / print 的分别补(整词判;空 perms 不产生前导逗号) */
UPDATE rp
   SET perms = CASE WHEN ISNULL(rp.perms, N'') = N'' THEN N'view'
                    ELSE rp.perms + N',view' END
  FROM yj_role_panel rp
 WHERE rp.panel_code = N'WO_BOM_SHEET'
   AND N',' + REPLACE(ISNULL(rp.perms, N''), N' ', N'') + N',' NOT LIKE N'%,view,%';
PRINT N'[授权] WO_BOM_SHEET 补 view,行数: ' + CAST(@@ROWCOUNT AS nvarchar(10));
GO

UPDATE rp
   SET perms = CASE WHEN ISNULL(rp.perms, N'') = N'' THEN N'query'
                    ELSE rp.perms + N',query' END
  FROM yj_role_panel rp
 WHERE rp.panel_code = N'WO_BOM_SHEET'
   AND N',' + REPLACE(ISNULL(rp.perms, N''), N' ', N'') + N',' NOT LIKE N'%,query,%';
PRINT N'[授权] WO_BOM_SHEET 补 query,行数: ' + CAST(@@ROWCOUNT AS nvarchar(10));
GO

UPDATE rp
   SET perms = CASE WHEN ISNULL(rp.perms, N'') = N'' THEN N'print'
                    ELSE rp.perms + N',print' END
  FROM yj_role_panel rp
 WHERE rp.panel_code = N'WO_BOM_SHEET'
   AND N',' + REPLACE(ISNULL(rp.perms, N''), N' ', N'') + N',' NOT LIKE N'%,print,%';
PRINT N'[授权] WO_BOM_SHEET 补 print,行数: ' + CAST(@@ROWCOUNT AS nvarchar(10));
GO

/* ---------- B. 面板名译名(scope=panel;与 EQUIP_SUMMARY 同款) ---------- */
IF OBJECT_ID('dbo.yj_translation') IS NULL
BEGIN
  RAISERROR(N'[SKIP] yj_translation 不存在,译名跳过(不影响授权)', 10, 1);
END
ELSE
BEGIN
  DECLARE @t TABLE (locale varchar(10), text nvarchar(200));
  INSERT INTO @t (locale, text) VALUES
   ('en',    N'Work Order Material Sheet'),
   ('zh-TW', N'工單物料表'),
   ('ja',    N'工単部品表'),
   ('ko',    N'작업지시 자재표'),
   ('es',    N'Hoja de materiales de la orden de trabajo'),
   ('fr',    N'Fiche de matières de l''ordre de fabrication'),
   ('de',    N'Arbeitsauftrag-Materialblatt'),
   ('ru',    N'Ведомость материалов заказа'),
   ('vi',    N'Bảng vật tư lệnh sản xuất'),
   ('th',    N'ตารางวัสดุของใบสั่งผลิต');

  INSERT INTO yj_translation (scope, ref_key, locale, text, source)
  SELECT 'panel', N'工单物料表', t.locale, t.text, 'manual'
    FROM @t t
   WHERE NOT EXISTS (SELECT 1 FROM yj_translation x
                      WHERE x.scope = 'panel' AND x.ref_key = N'工单物料表' AND x.locale = t.locale);
  PRINT N'[译名] 工单物料表 新增 ' + CAST(@@ROWCOUNT AS nvarchar(10)) + N' 条';
END
GO

/* ---------- C. 自检 ---------- */
/* C1:凡有 WORK_ORDER_LIST 查看权的角色,必须有 WO_BOM_SHEET 的 view
   (管理员 is_admin='Y' 恒放行,不在此列) */
DECLARE @miss int = (
  SELECT COUNT(*)
    FROM yj_role r
   WHERE r.is_admin <> 'Y'
     AND EXISTS (SELECT 1 FROM yj_role_panel s
                  WHERE s.role_id = r.id
                    AND s.panel_code = N'WORK_ORDER_LIST'
                    AND s.perms LIKE '%view%')
     AND NOT EXISTS (SELECT 1 FROM yj_role_panel x
                      WHERE x.role_id = r.id AND x.panel_code = N'WO_BOM_SHEET'
                        AND N',' + REPLACE(ISNULL(x.perms, N''), N' ', N'') + N',' LIKE N'%,view,%')
);
IF @miss > 0
    RAISERROR(N'[自检] 仍有 %d 个角色能看生产工单但没有 WO_BOM_SHEET 的 view', 16, 1, @miss);

/* C2:WO_BOM_SHEET 的授权行必须含 print(打印按钮与 POST /print 都靠这个词) */
DECLARE @bad int = (
  SELECT COUNT(*) FROM yj_role_panel
   WHERE panel_code = N'WO_BOM_SHEET'
     AND N',' + REPLACE(ISNULL(perms, N''), N' ', N'') + N',' NOT LIKE N'%,print,%'
);
IF @bad > 0
    RAISERROR(N'[自检] 有 %d 条 WO_BOM_SHEET 授权缺 print', 16, 1, @bad);

/* C3:面板名译名至少要有 en(AGENTS.md 多语言强制规范) */
IF OBJECT_ID('dbo.yj_translation') IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM yj_translation
                    WHERE scope = 'panel' AND ref_key = N'工单物料表' AND locale = 'en')
    RAISERROR(N'[自检] 工单物料表 缺 en 面板名译名', 16, 1);

PRINT N'[完成] WO_BOM_SHEET 授权 + 译名就绪(两账套均需执行)';
GO
