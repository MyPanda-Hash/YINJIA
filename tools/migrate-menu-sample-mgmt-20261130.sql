/* ============================================================================
 * migrate-menu-sample-mgmt-20261130.sql — 2026-11-30
 *   菜单:样品检验 › 新增二级分组「样品管理」,把 送样登记表 / 样品检验汇总表 挂进去
 *
 * 【用户口径(2026-11-30)】「样品管理中增加新的列为样品管理,并将送样登记表和样品检验汇总表
 *   转移到样品管理列下面。」
 *
 * 【导航基线在代码里,本脚本只对齐"菜单覆盖层"】
 *   · 基线唯一真源 = frontend/src/business/menus.js(本次已改:样品检验 › 样品管理 ›
 *     送样登记表 qcSampleReg + 样品检验汇总表 qcInspSummary;检验委托单仍直属样品检验)。
 *   · 覆盖层 = yj_menu_node(系统管理平台 › 菜单设计):只存 title/parent_code/seq/hidden,
 *     合并口径见 frontend/src/business/menuOverrides.js。
 *   ⇒ 正式库 HSDZ_MES 的 yj_menu_node **一行都没有**(菜单全按代码基线),本次改动**无需执行任何 SQL**;
 *     本脚本对它是一次 SKIP。
 *   ⇒ 测试库 HSDZ_MES_TEST 有一份 2026-11-19/11-20 的菜单设计快照(222 行,整棵树被冻结),
 *     其中 qcSampleReg / qcInspSummary 的 parent_code 仍是 qcSample ⇒ 不补齐的话,新分组会因
 *     "没有子项"被前端 pickVisibleTree 丢掉,测试账套看不到这次调整。
 *
 * 【做什么(幂等)】
 *   ① 若覆盖层里没有 qcSample 子树的任何行 ⇒ SKIP(正式库/全新库走代码基线,无需覆盖);
 *   ② 补一行 qcSampleMgmt(parent=qcSample,seq=166,is_new=0):用户同日订正「把委托检验单放在左侧」
 *      ⇒ 检验委托单(165)在前、样品管理(166)在后;
 *   ③ 把 qcSampleReg / qcInspSummary 的 parent_code 从 qcSample 改成 qcSampleMgmt(标题不动,
 *      测试账套里「内部检测目录」这个自定义名继续保留);
 *   ④ 末尾自检:两行 parent 必须已是 qcSampleMgmt,分组行必须存在且挂在 qcSample 下。
 *
 * 【两账套】先正式库 HSDZ_MES(预期 SKIP)、后测试库 HSDZ_MES_TEST(预期 3 行变更)。
 *   正式库以后若有人在「菜单设计」里保存过菜单,再跑一遍同样幂等生效。
 * ============================================================================ */
SET NOCOUNT ON;
DECLARE @dbn sysname = DB_NAME();

IF OBJECT_ID('dbo.yj_menu_node', 'U') IS NULL
BEGIN
  RAISERROR(N'[SKIP] %s:yj_menu_node 不存在(未启用菜单覆盖层),本脚本不执行', 10, 1, @dbn);
  RETURN;
END

IF NOT EXISTS (SELECT 1 FROM dbo.yj_menu_node WHERE menu_code IN (N'qcSampleReg', N'qcInspSummary'))
BEGIN
  RAISERROR(N'[SKIP] %s:菜单覆盖层没有样品检验子树(按代码基线显示),本脚本不执行', 10, 1, @dbn);
  RETURN;
END

IF NOT EXISTS (SELECT 1 FROM dbo.yj_menu_node WHERE menu_code = N'qcSample')
BEGIN
  RAISERROR(N'[SKIP] %s:菜单覆盖层没有 qcSample 行(该账套未冻结样品检验菜单),本脚本不执行', 10, 1, @dbn);
  RETURN;
END

-- ① 分组行:新分组在覆盖层里补一行(排 166 —— 用户口径「把委托检验单放在左侧」⇒
--    检验委托单 165 在前,样品管理 166 在后)
IF NOT EXISTS (SELECT 1 FROM dbo.yj_menu_node WHERE menu_code = N'qcSampleMgmt')
BEGIN
  INSERT INTO dbo.yj_menu_node (menu_code, parent_code, title, seq, hidden, is_new, icon, operator, updated_at)
  VALUES (N'qcSampleMgmt', N'qcSample', N'样品管理', 166, 0, 0, N'Box', N'migrate-20261130', SYSDATETIME());
  RAISERROR(N'[改] %s:菜单覆盖层补 qcSampleMgmt(样品管理,parent=qcSample,seq=166)', 10, 1, @dbn);
END
ELSE IF EXISTS (SELECT 1 FROM dbo.yj_menu_node
                 WHERE menu_code = N'qcSampleMgmt' AND (parent_code <> N'qcSample' OR seq <> 166))
BEGIN
  UPDATE dbo.yj_menu_node
     SET parent_code = N'qcSample', seq = 166, updated_at = SYSDATETIME()
   WHERE menu_code = N'qcSampleMgmt';
  RAISERROR(N'[改] %s:qcSampleMgmt 回正(parent=qcSample, seq=166 —— 排在检验委托单之后)', 10, 1, @dbn);
END

-- ② 两个面板叶子挂到「样品管理」下(标题不动)
UPDATE dbo.yj_menu_node
   SET parent_code = N'qcSampleMgmt', updated_at = SYSDATETIME()
 WHERE menu_code IN (N'qcSampleReg', N'qcInspSummary')
   AND ISNULL(parent_code, N'') <> N'qcSampleMgmt';

DECLARE @n int = @@ROWCOUNT;
RAISERROR(N'[改] %s:送样登记表/样品检验汇总表 parent -> qcSampleMgmt,命中 %d 行', 10, 1, @dbn, @n);

-- ③ 自检
IF EXISTS (SELECT 1 FROM dbo.yj_menu_node
            WHERE menu_code IN (N'qcSampleReg', N'qcInspSummary')
              AND ISNULL(parent_code, N'') <> N'qcSampleMgmt')
BEGIN
  RAISERROR(N'[FAIL] %s:送样登记表/样品检验汇总表 未挂到 qcSampleMgmt', 16, 1, @dbn);
  RETURN;
END

IF NOT EXISTS (SELECT 1 FROM dbo.yj_menu_node WHERE menu_code = N'qcSampleMgmt' AND parent_code = N'qcSample' AND seq = 166)
BEGIN
  RAISERROR(N'[FAIL] %s:qcSampleMgmt 行缺失,或 parent/seq 不是 qcSample/166', 16, 1, @dbn);
  RETURN;
END

RAISERROR(N'[PASS] %s:菜单覆盖层已对齐(样品管理 qcSampleMgmt ← 送样登记表/样品检验汇总表)', 10, 1, @dbn);
