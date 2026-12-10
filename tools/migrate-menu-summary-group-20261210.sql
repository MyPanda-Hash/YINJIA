/* ============================================================================
 * migrate-menu-summary-group-20261210.sql — 2026-12-10
 *   菜单:测试申请汇总表 / 设备使用汇总表 / 仪器使用汇总表 从「实验室使用记录表」
 *   **搬到**新分类「试验记录汇总表」(研发管理 › 测试记录 下的第三列卡片)
 *
 * 【用户口径(2026-12-10)】
 *   「为当前的三个试验记录汇总表增加一个分类列。」→ 追问澄清:
 *   「不是加分类列是增加一个，数据记录表和实验室记录表这种分类，不是为这三个汇总表增加列。」
 *   ⇒ 不是给三张汇总表加字段,而是给它们在左栏加一个**分类(卡片列)**,与
 *     「数据记录表」「实验室使用记录表」平级。
 *
 * 【基线在代码里,本脚本只对齐「菜单覆盖层」】
 *   · 基线唯一真源 = frontend/src/business/menus.js(本次已改:rdSummary 新分组收拢三项;
 *     rdLab 回到 4 张登记表;三张页面的 path / panelCode / 路由 / 权限一字节未动)。
 *   · 覆盖层 = yj_menu_node(系统管理平台 › 菜单设计):只存 title/parent_code/seq/hidden,
 *     合并口径见 frontend/src/business/menuOverrides.js。
 *   ⇒ 覆盖层里**没有这三行**的账套(开发机 HSDZ_MES 现在 0 行;测试库 2026-11-19 快照里
 *     也没有 rdTestApplySummary / rdEquipSummary / rdInstrSummary),本脚本是 SKIP ——
 *     菜单按代码基线显示,三张汇总页本来就会出现在新分类里。
 *   ⇒ 覆盖层里**有这三行**的账套(生产服务器曾整表回写快照),不修的话代码改了界面也不变
 *     (2026-12-01 菜单覆盖行事故同一类):把 parent_code 改到 rdSummary 即可。
 *
 * 【做什么(幂等)】
 *   ① 表不存在 ⇒ SKIP;
 *   ② 三行中若有任意一行存在 ⇒ parent_code 统一改为 'rdSummary'(标题/seq 保持用户改过的值;
 *      rdSummary 本身不需要覆盖行 —— 基线分组一定会渲染,子项顺序按基线 测试申请/设备/仪器);
 *   ③ 末尾自检:三行(若存在)不得再挂在别的父级下。
 *
 * 【两账套】先正式库 HSDZ_MES(预期 SKIP:无覆盖行)、后测试库 HSDZ_MES_TEST(预期 SKIP:
 *   快照里没有这三个 menu_code)。脚本对将来含这三行的快照同样幂等。
 * ============================================================================ */
SET NOCOUNT ON;
DECLARE @dbn sysname = DB_NAME();

IF OBJECT_ID('dbo.yj_menu_node', 'U') IS NULL
BEGIN
  RAISERROR(N'[SKIP] %s:yj_menu_node 不存在(未启用菜单覆盖层),本脚本不执行', 10, 1, @dbn);
  RETURN;
END

IF NOT EXISTS (SELECT 1 FROM dbo.yj_menu_node
               WHERE menu_code IN (N'rdTestApplySummary', N'rdEquipSummary', N'rdInstrSummary'))
BEGIN
  RAISERROR(N'[SKIP] %s:菜单覆盖层没有三张汇总页的行(全按代码基线),本脚本不执行', 10, 1, @dbn);
  RETURN;
END

UPDATE dbo.yj_menu_node
   SET parent_code = N'rdSummary',
       operator    = N'migrate-20261210',
       updated_at  = SYSDATETIME()
 WHERE menu_code IN (N'rdTestApplySummary', N'rdEquipSummary', N'rdInstrSummary')
   AND ISNULL(parent_code, N'') <> N'rdSummary';

DECLARE @n int = @@ROWCOUNT;
IF @n > 0
  RAISERROR(N'[改] %s:三张汇总页 -> parent=rdSummary(试验记录汇总表),命中 %d 行', 10, 1, @dbn, @n);
ELSE
  RAISERROR(N'[本已对齐] %s:三张汇总页已挂在 rdSummary 下,未改动', 10, 1, @dbn);

-- 自检:有覆盖行时不得再挂在别的父级下
IF EXISTS (SELECT 1 FROM dbo.yj_menu_node
            WHERE menu_code IN (N'rdTestApplySummary', N'rdEquipSummary', N'rdInstrSummary')
              AND ISNULL(parent_code, N'') <> N'rdSummary')
BEGIN
  RAISERROR(N'[FAIL] %s:仍有汇总页覆盖行挂在 rdSummary 之外', 16, 1, @dbn);
  RETURN;
END

RAISERROR(N'[PASS] %s:菜单覆盖层已对齐(三张汇总页 -> 研发管理 › 测试记录 › 试验记录汇总表)', 10, 1, @dbn);
