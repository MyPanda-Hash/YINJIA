/**
 * 产品信息表（RD_PROD_INFO）目标版式（2026-11-17 用户口径，1117问题 #7）。
 *
 * 用户四条口径：「客户名里已含编码 … 挤一格」「应用场景加标准库功能」
 *   「BOM 默认就是新增一行数据行」+ 目标版式里尺寸行的「外径±公差」写法。
 *
 * 已核实现状（不需要改，作为基线钉住）：
 *   · 一、产品基本信息 的行序/字段与目标版式一致（项目编号|项目名称 / 产品编号|客户名称 /
 *     客户编码|客户料号 / 产品管控等级|产品功能类别 / 产品形态|应用场景）；
 *   · 产品管控等级 / 产品功能类别 / 产品形态 三个字段的 data_type 已是「标准库」⇒ 自动出维护入口。
 * 本次改动：应用场景→标准库、BOM 默认一行、尺寸三格提示词。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { recordSheetConfigs } from './recordSheetConfigs.js'

const cfg = recordSheetConfigs.RD_PROD_INFO
const mig = readFileSync(
  new URL('../../../../tools/migrate-prod-info-scene-stdlib-20261117.sql', import.meta.url), 'utf8')

const basic = (cfg.sections || []).find((s) => s.bar === '一、产品基本信息')

test('基本信息区行序与目标版式一致（应用场景独占一行、客户料号成对）', () => {
  assert.ok(basic, '缺「一、产品基本信息」')
  const flat = []
  for (const row of basic.rows) {
    for (const pair of row.pairs || []) {
      if (pair.cells) pair.cells.forEach((c) => flat.push(c.key))
      else flat.push(pair.key)
    }
  }
  // 2026-12-10 用户口径：「产品信息表这里需要能增加产品名称」——
  //   2026-11-19 大标题固定成「产品信息表」后纸面没有产品名称输入口，这里补一整行。
  //   目标版式 = 4 行双列 + 2 行整行（产品名称 / 应用场景）。
  assert.deepEqual(flat, ['立项编号', '立项名称', '产品名称', '产品编号', '客户名称',
    '客户料号', '产品管控等级', '产品功能类别', '产品形态', '应用场景'],
  '行序 = 立项编号|立项名称 / 产品名称 / 产品编号|客户名称 / 客户料号|产品管控等级 / 产品功能类别|产品形态 / 应用场景')
  assert.ok(!flat.includes('客户编码'), '客户编码 2026-11-19 起不再上纸面')

  // 每行的列占位必须正好等于面板网格列数（grid = 130+260+130+260 = 4 列），
  // 多一列会串行、少一列会把下一行拽进来。
  const nCols = (cfg.grid || []).length
  assert.equal(nCols, 4, 'RD_PROD_INFO 网格 = 4 列')
  const spans = basic.rows.map((row) => (row.pairs || []).reduce((sum, p) => {
    const label = p.lspan || 1
    const value = p.cells ? (p.cells.length - 1) + (p.vspan || 1) : (p.vspan || 1)
    return sum + label + value
  }, 0))
  assert.deepEqual(spans, [4, 4, 4, 4, 4, 4], `每行列占位必须 = ${nCols}（实测 ${spans.join('/')}）`)

  const nameRow = basic.rows.find((r) => (r.pairs || []).some((p) => p.key === '产品名称'))
  assert.ok(nameRow, '缺产品名称行')
  assert.equal((nameRow.pairs || []).length, 1, '产品名称必须独占一行（长名称不能挤半行）')
  assert.equal(nameRow.pairs[0].vspan, 3, '产品名称整行值区 vspan:3（标签 1 + 值 3 = 4）')

  const sceneRow = basic.rows.find((r) => (r.pairs || []).some((p) => p.key === '应用场景'))
  assert.equal((sceneRow.pairs || []).length, 1, '应用场景必须独占一行')
  assert.equal(sceneRow.pairs[0].vspan, 3, '应用场景整行值区 vspan:3（标签 1 + 值 3 = 4）')

  const partRow = basic.rows.find((r) => (r.pairs || []).some((p) => p.key === '客户料号'))
  assert.equal((partRow.pairs || []).length, 2, '客户料号必须与另一格配对，不能单独占一行')
  assert.deepEqual(partRow.pairs.map((p) => p.key), ['客户料号', '产品管控等级'],
    '客户料号与产品管控等级配对（不破坏设计纸面线框）')
})

test('RD_PROD_INFO 纸面不画必填红星（保存校验不受影响）', () => {
  // 2026-11-20 用户口径：「必填项用 / 占位，不要那个红点了」。
  // 面板级开关，只影响本面板;全局 .rs-req::after 保留（2026-11-17 用户要求过其它面板必填标红）。
  assert.equal(cfg.hideRequiredMark, true, 'RD_PROD_INFO 必须声明 hideRequiredMark:true')
  const others = Object.entries(recordSheetConfigs)
    .filter(([code, c]) => code !== 'RD_PROD_INFO' && c?.hideRequiredMark === true)
  assert.deepEqual(others.map(([code]) => code), [], '不得把 hideRequiredMark 扩散到其它面板')
})

test('应用场景改成标准库（可维护），并种入历史取值', () => {
  assert.match(mig, /data_type = N'标准库', dict_sql = N'prod\.scene'/, '字段要改标准库')
  // 种库走**动态 SQL**（sp_executesql）：两账套 schema 不同步，测试库没有 [应用场景] 列，
  //   而 IF COL_LENGTH(...) 包不住批编译期的列名解析（实测 207），所以整段拼串执行。
  assert.match(mig, /EXEC sp_executesql @seedSql/, '种库必须是动态 SQL')
  assert.match(mig, /INSERT INTO yj_std_lib[\s\S]*prod\.scene/, '要把历史取值种进库')
  assert.match(mig, /IF COL_LENGTH\('rd_prod_info_head', N'应用场景'\) IS NOT NULL/, '缺列要跳过')
})

test('BOM 表默认生成一行（面板级 seedRows）', () => {
  assert.deepEqual(cfg.seedRows, [{ 序号: 1 }], 'RD_PROD_INFO 应有 1 行预置')
  const bom = (cfg.dataTables || []).find((d) => d.tablesAfterBar === '三、产品BOM表')
  assert.ok(bom, '缺 BOM 数据表')
  // 面板明细只有 BOM 一张表 ⇒ 面板级 seedRows 不会铺到别的页
  assert.equal((cfg.dataTables || []).length, 1, '若将来加第二张明细表，seedRows 必须改成按表预置')
})

test('尺寸两行都是「三内格」（外径±公差mm / 内径±公差mm / 长度±公差）', () => {
  // 2026-11-18 用户口径「产品整体尺寸还没有弄好」：目标版式里这一行与下方「炭棒尺寸」**同形**，
  //   是一行标签 + 三个内格，而不是一整格自由文本（旧实现一整格，占位词里讲三段写法）。
  const size = (cfg.sections || []).find((s) => s.bar === '二、规格与尺寸')
  const overall = size.rows[0].pairs[0]
  assert.deepEqual(overall.cells.map((c) => c.key), ['整体外径', '整体内径', '整体长度'], '整体尺寸三格')
  assert.deepEqual(overall.cells.map((c) => c.ph), ['外径±公差mm', '内径±公差mm', '长度±公差'])
  const rod = size.rows[1].pairs[0]
  assert.deepEqual(rod.cells.map((c) => c.ph), ['外径±公差mm', '内径±公差mm', '长度±公差'])
})

test('应用场景的 config.type 必须是 select（配合元数据的标准库）', () => {
  // 元数据改成标准库还不够：渲染层按 config 的 type 决定出输入框还是下拉，
  // 写 'text' 时标准库维护入口不会出现（2026-11-17 实测踩到，截图里该格是空白框）。
  const basic = (cfg.sections || []).find((s) => s.bar === '一、产品基本信息')
  const pair = basic.rows.flatMap((r) => r.pairs || []).find((p) => p.key === '应用场景')
  assert.ok(pair, '缺应用场景')
  assert.equal(pair.type, 'select', '应用场景必须按 select 渲染')
})
