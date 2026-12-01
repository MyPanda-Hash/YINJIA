/* ============================================================================
 * migrate-sample-reg-multiline-20261130.sql — 2026-11-30
 *   送样登记表(SAMPLE_REG)明细页签「内部检测目录」:测试周期 / 检测标准备注 → 多行文本(+ 登记展开宽度)
 *
 * 【用户口径(2026-11-30)】「样品检验的送样登记表表格需要能够显示多行文本。」
 *   附截图红框两列:测试周期显示 `2-3个工作日出数据，5...`(19 字被压成一行 + 省略号),
 *   检测标准备注那列 `生活饮用水标准检验方法` / `水质钙镁测定 火焰原子吸收分光光度法` 同样被截。
 *
 * 【根因(两层)】
 *   ① 两列在 yj_field 里登记 data_type='文本' ⇒ 前端按**单行**渲染:PanelxList 的 .detail 表格里
 *      `.cell-lazy` 是 white-space:nowrap + text-overflow:ellipsis ⇒ 一行装不下就省略号,
 *      只有点开编辑才看得到全段(与 2026-10-15「当前需要点击后才能显示多行,不点击就不能」同一类现象)。
 *   ② 明细表列宽原先只按**列名标签字数**推算,完全不理 yj_field.width ⇒ 即使改成多行文本,
 *      19 个字落在 81px 列里会折成 5 行、整行高 97px(实测)。
 *
 * 【做法】
 *   · 元数据:两列 data_type → 「多行文本」,并按长文本给登记宽度(测试周期 160 / 检测标准备注 240)。
 *     纯文本格随即加 cell-multiline(white-space:pre-wrap / overflow-wrap:anywhere,并关掉 tooltip)
 *     ⇒ 按列宽自动折行、行高随内容长高;编辑态是可自撑高的 textarea。
 *   · 前端(同批):core/panel/detailColWidth.js 让**明细/档案表格的「多行文本」列认 yj_field.width**
 *     (封顶 360),其余字段类型一字不动 —— 见该模块头注与单测 detailColWidth.test.js。
 *     宽度是"给长文本展开"的,不是把列撑满:两列合计 400 / 全表 ~1360,其余列宽度基本不变。
 *
 * 【不动 检测标准 / 检测元素】它们 place='query,detail'(同时是「查询」弹窗的条件项),
 *   改多行文本会连带改查询弹窗里的输入控件;本次用户红框只点这两列。
 * 【不动 备注】备注列同样偏长,但截图里全为空;改成多行文本后 25 字的备注在 69px 列里会折 7 行、
 *   把整行撑到 169px(实测)—— 收益不抵代价,故本次不动(仍按单行省略号渲染,与原状一致)。
 *
 * 【幂等】两段 UPDATE 都自带「当前值不是目标值」条件 ⇒ 重跑命中 0 行;
 *   末尾自检:面板/字段不存在 ⇒ SKIP(10 级);类型或宽度不符 ⇒ 16 级报错(DbSync 判失败、不写 yj_schema_log)。
 *
 * 【两账套】先正式库 HSDZ_MES、后测试库 HSDZ_MES_TEST —— 两个都要执行(脚本幂等)。
 *
 * 【验证】刷新面板:两列整段折行、无省略号(测试周期约 3 行、检测标准备注 1~2 行),行高约 61px;
 *   点格进入编辑是 textarea(可输入换行)。
 * ============================================================================ */
SET NOCOUNT ON;
DECLARE @dbn sysname = DB_NAME();

IF OBJECT_ID('dbo.yj_field') IS NULL
BEGIN
  RAISERROR(N'[SKIP] %s:yj_field 不存在,本脚本不执行', 10, 1, @dbn);
  RETURN;
END

IF NOT EXISTS (SELECT 1 FROM dbo.yj_panel WHERE panel_code = N'SAMPLE_REG')
BEGIN
  RAISERROR(N'[SKIP] %s:SAMPLE_REG 面板不存在,本脚本不执行', 10, 1, @dbn);
  RETURN;
END

IF (SELECT COUNT(*) FROM dbo.yj_field
     WHERE panel_code = N'SAMPLE_REG' AND place LIKE N'%detail%'
       AND label IN (N'测试周期', N'检测标准备注')) <> 2
BEGIN
  RAISERROR(N'[SKIP] %s:SAMPLE_REG 的 测试周期/检测标准备注 字段不齐,本脚本不执行', 10, 1, @dbn);
  RETURN;
END

-- ── ① 类型:两列 → 多行文本 ──
UPDATE dbo.yj_field
   SET data_type = N'多行文本'
 WHERE panel_code = N'SAMPLE_REG'
   AND label IN (N'测试周期', N'检测标准备注')
   AND place LIKE N'%detail%'
   AND (data_type IS NULL OR data_type <> N'多行文本');

DECLARE @n1 int = @@ROWCOUNT;
RAISERROR(N'[改] %s:两列 data_type -> 多行文本,命中 %d 行', 10, 1, @dbn, @n1);

-- ── ② 登记宽度(明细表对「多行文本」列按 yj_field.width 给展开宽度) ──
UPDATE dbo.yj_field
   SET width = CASE label WHEN N'测试周期' THEN 160 WHEN N'检测标准备注' THEN 240 END
 WHERE panel_code = N'SAMPLE_REG'
   AND place LIKE N'%detail%'
   AND (   (label = N'测试周期'     AND ISNULL(width, 0) <> 160)
        OR (label = N'检测标准备注' AND ISNULL(width, 0) <> 240));

DECLARE @n2 int = @@ROWCOUNT;
RAISERROR(N'[改] %s:两列登记宽度 -> 160/240,命中 %d 行', 10, 1, @dbn, @n2);

-- ── 自检:类型 + 宽度都必须落对 ──
IF EXISTS (SELECT 1 FROM dbo.yj_field
            WHERE panel_code = N'SAMPLE_REG' AND place LIKE N'%detail%'
              AND label IN (N'测试周期', N'检测标准备注')
              AND (data_type IS NULL OR data_type <> N'多行文本'))
BEGIN
  RAISERROR(N'[FAIL] %s:SAMPLE_REG 两列未全部落成 多行文本', 16, 1, @dbn);
  RETURN;
END

IF EXISTS (SELECT 1 FROM dbo.yj_field
            WHERE panel_code = N'SAMPLE_REG' AND place LIKE N'%detail%'
              AND (   (label = N'测试周期'     AND ISNULL(width, 0) <> 160)
                   OR (label = N'检测标准备注' AND ISNULL(width, 0) <> 240)))
BEGIN
  RAISERROR(N'[FAIL] %s:SAMPLE_REG 两列登记宽度不是 160/240', 16, 1, @dbn);
  RETURN;
END

RAISERROR(N'[PASS] %s:SAMPLE_REG 测试周期/检测标准备注 = 多行文本,宽度 160/240', 10, 1, @dbn);
