/* ============================================================================
 * migrate-menu-qctcin-to-qcdoc-20261208.sql — 2026-12-08
 *   菜单:不合格品处理单(来料)从 品质管理 › 来料品质 **搬到** 品质管理 › 质量单据(组末)
 *
 * 【用户口径(2026-12-08)】
 *   「帮我将当前的不合格处理单移动到质量单据中」+ 现场截图(来料品质列里「不合格品处理单(来料)」
 *   画红框,红色箭头指向「质量单据」列的最后一行)⇒ 放进质量单据、排在组末尾。
 *
 * 【导航基线在代码里,本脚本只对齐「菜单覆盖层」】
 *   · 基线唯一真源 = frontend/src/business/menus.js(本次已改:qcTcIn 从 qc.incoming
 *     移到 qc.qcDoc 末尾;面板码 QC_TC_IN / 路径 / 表 qc_tc_in / 前缀 TCI / 权限行一字节未动)。
 *   · 覆盖层 = yj_menu_node(系统管理平台 › 菜单设计):只存 title/parent_code/seq/hidden,
 *     合并口径见 frontend/src/business/menuOverrides.js。
 *   ⇒ 覆盖层里**没有 qcTcIn 行**的账套(开发机 HSDZ_MES 现在 0 行),本脚本对该项是 SKIP ——
 *     菜单按代码基线显示,本来就排在新位置(无覆盖行 ⇒ seq 取基线顺序,排在显式 seq 的兄弟之后)。
 *   ⇒ 覆盖层里**有 qcTcIn 行**的账套(测试库 HSDZ_MES_TEST 那份 2026-11-19 快照把该行钉在
 *     purchaseDoc 下、还叫「特采单」),不修的话代码改了界面也不变(2026-12-01 同一类事故)。
 *
 * 【为什么还要补一行 qcNcdpFin(不合格品处理单(成品))】
 *   两份老快照(生产 2026-11-29 / 测试 2026-11-19)都没有 qcNcdpFin 行 ⇒ 它在那边靠基线
 *   顺序排到质量单据组**最后**(seq = 1e9+基线序)。本次把来料处理单搬到组末后,若不补这一行,
 *   组末会变成「… 生产异常分析报告 → 不合格品处理单(来料) → 不合格品处理单(成品)」,
 *   与用户截图(成品排在制程与自制物料之间)不一致,来料单也不是真正的最后一行。
 *   补法:seq 取「不合格品处理单(制程)」的 seq —— 同 seq 时按基线顺序决胜负(制程在前),
 *   于是成品回到「制程 → 成品 → 自制物料」的原位(与代码基线一致)。
 *
 * 【做什么(幂等)】
 *   ① 表不存在 ⇒ SKIP;
 *   ② qcTcIn:有行 ⇒ parent_code='qcDoc'、title='不合格品处理单(来料)'、
 *      seq = 质量单据组(除自己外)最大值 + 1 = 组末;
 *   ③ qcNcdpFin:覆盖层里没有这一行、但质量单据组确有覆盖行、且有「不合格品处理单(制程)」行
 *      ⇒ 补一行(seq 同制程),让成品回到原位;
 *   ④ 末尾自检:qcTcIn(若有行)必须已在 qcDoc 且是新名;qcNcdpFin 若补过必须存在。
 *
 * 【两账套】先正式库 HSDZ_MES(预期 SKIP:无覆盖行)、后测试库 HSDZ_MES_TEST(预期 2 行)。
 *   生产库 220 行快照已用 /api/sys/menu/nodes 整表回写对齐(见
 *   tools/archive/_menu-qctcin-qcdoc-20261208/),本脚本对它同样幂等。
 * ============================================================================ */
SET NOCOUNT ON;
DECLARE @dbn sysname = DB_NAME();

IF OBJECT_ID('dbo.yj_menu_node', 'U') IS NULL
BEGIN
  RAISERROR(N'[SKIP] %s:yj_menu_node 不存在(未启用菜单覆盖层),本脚本不执行', 10, 1, @dbn);
  RETURN;
END

IF NOT EXISTS (SELECT 1 FROM dbo.yj_menu_node WHERE menu_code = N'qcTcIn')
    AND NOT EXISTS (SELECT 1 FROM dbo.yj_menu_node WHERE parent_code = N'qcDoc')
BEGIN
  RAISERROR(N'[SKIP] %s:菜单覆盖层既没有 qcTcIn 行、也没有质量单据组覆盖行(全按代码基线),本脚本不执行', 10, 1, @dbn);
  RETURN;
END

-- ① qcTcIn 行(若有)回正:父节点 → 质量单据、标题 → 现名、seq = 组内最大值 + 1(排在组末;
--    seq 列 NOT NULL,不能写 NULL —— 第一次跑时踩到「Cannot insert the value NULL」)
IF EXISTS (SELECT 1 FROM dbo.yj_menu_node WHERE menu_code = N'qcTcIn')
BEGIN
  UPDATE dbo.yj_menu_node
     SET parent_code = N'qcDoc',
         title       = N'不合格品处理单(来料)',
         seq         = ISNULL((SELECT MAX(x.seq) FROM dbo.yj_menu_node x
                                WHERE x.parent_code = N'qcDoc' AND x.menu_code <> N'qcTcIn'), 0) + 1,
         operator    = N'migrate-20261208',
         updated_at  = SYSDATETIME()
   WHERE menu_code = N'qcTcIn'
     AND (ISNULL(parent_code, N'') <> N'qcDoc'
          OR ISNULL(title, N'')    <> N'不合格品处理单(来料)');

  DECLARE @n1 int = @@ROWCOUNT;
  IF @n1 > 0
    RAISERROR(N'[改] %s:qcTcIn -> parent=qcDoc / 标题=不合格品处理单(来料) / seq=组末,命中 %d 行', 10, 1, @dbn, @n1);
  ELSE
    RAISERROR(N'[本已对齐] %s:qcTcIn 已在 qcDoc 下且标题正确,未改动', 10, 1, @dbn);
END
ELSE
  RAISERROR(N'[跳过] %s:覆盖层没有 qcTcIn 行(按代码基线显示,已在质量单据组末)', 10, 1, @dbn);

-- ② 补 qcNcdpFin(不合格品处理单(成品)):老快照漏了这一行 ⇒ 它靠基线顺序掉到组末,
--    本次搬进来的来料单就不是最后一行了。seq 同「不合格品处理单(制程)」,靠基线顺序排在制程之后。
IF NOT EXISTS (SELECT 1 FROM dbo.yj_menu_node WHERE menu_code = N'qcNcdpFin')
   AND EXISTS (SELECT 1 FROM dbo.yj_menu_node WHERE parent_code = N'qcDoc')
   AND EXISTS (SELECT 1 FROM dbo.yj_menu_node WHERE menu_code = N'qcNcdp')
BEGIN
  DECLARE @seqFin int = (SELECT seq FROM dbo.yj_menu_node WHERE menu_code = N'qcNcdp');
  INSERT INTO dbo.yj_menu_node (menu_code, parent_code, title, seq, hidden, is_new, icon, operator, updated_at)
  VALUES (N'qcNcdpFin', N'qcDoc', N'不合格品处理单(成品)', @seqFin, 0, 0, N'Box', N'migrate-20261208', SYSDATETIME());
  RAISERROR(N'[补] %s:补 qcNcdpFin(不合格品处理单(成品),parent=qcDoc,seq=%d —— 与制程同 seq,基线顺序排在它之后)', 10, 1, @dbn, @seqFin);
END

-- ③ 自检
IF EXISTS (SELECT 1 FROM dbo.yj_menu_node
            WHERE menu_code = N'qcTcIn'
              AND (ISNULL(parent_code, N'') <> N'qcDoc'
                   OR ISNULL(title, N'')    <> N'不合格品处理单(来料)'))
BEGIN
  RAISERROR(N'[FAIL] %s:qcTcIn 仍未挂到 qcDoc 或标题仍是旧名「特采单」', 16, 1, @dbn);
  RETURN;
END

RAISERROR(N'[PASS] %s:菜单覆盖层已对齐(不合格品处理单(来料) qcTcIn -> 品质管理 › 质量单据,组末)', 10, 1, @dbn);
