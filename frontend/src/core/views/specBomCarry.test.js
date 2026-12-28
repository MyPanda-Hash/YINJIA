/**
 * specBomCarry.test.js —— 规格书「1.关键物料列表」由产品编号选择自动带出
 *
 * 【需求来源】用户 2026-10-29 口径:
 *   「现在把这个规格书的 1.关键物料列表 改为在选择产品信息表的产品编号的时候,
 *     由产品信息表带过来」
 *   「从产品信息表的 BOM 明细带」(追问数据源时的回答)
 *   「B. 清空后整表重带」(追问已有手工行怎么处理时的回答)
 *
 * 【链路澄清(两条链同源)】
 *   产品信息表 BOM 明细 = **权威源**;产品信息表归档时它同时被写进物料清单(mate)
 *   (见后端 ButtonService.syncProdBomToMaterialList)。
 *   ⇒ 规格书带料**直接读产品信息表的 BOM 明细**,不绕道物料清单 —— 避免"归档前物料清单还没有
 *     这批料、规格书就带不出来"的空窗。
 *
 * 【覆盖语义 B = 清空后整表重带】
 *   换成另一个产品编号时,必须先把本表区已有的物料行**清空**,再按新产品的 BOM 整批重建。
 *   否则旧产品的料会残留在新产品的规格书里(比"少了行"严重得多)。
 *   这也是它**不能**沿用既有「从物料清单引用」(那是追加 + 去重)的原因。
 */
import test from 'node:test'
import { hasSpecMaterials, productBomRows, replaceSpecMaterials } from './prodPickCarry.js'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const panels = readFileSync(new URL('./RecordSheetPanels.vue', import.meta.url), 'utf8')

function fnBody(src, name, max = 6000) {
  const at = src.indexOf('function ' + name)
  assert.ok(at >= 0, `找不到 ${name}`)
  const rest = src.slice(at + 10)
  const m = rest.search(/\n(?:async )?function |\n\/\/ ──|\n\/\*\*/)
  return src.slice(at, at + (m > 0 ? m + 10 : max))
}

test('① 选完产品编号后自动带 BOM(confirmProdPick 里要调用带货函数)', () => {
  const fn = fnBody(panels, 'confirmProdPick')
  assert.match(fn, /carryBomFromProdBom\s*\(/, 'confirmProdPick 末尾要触发带料')
})

test('② 手选和空表补带均按规格书授权读取产品信息表', () => {
  const fn = fnBody(panels, 'carryBomFromProdBom')
  assert.match(fn, /panelCode: 'RD_PROD_INFO', reference: true/)
  assert.match(fn, /_devFilePanel: props.panelCode/)
  assert.match(fn, /_exactDocNo: docNo/)
  assert.match(fn, /props.head !== head/)
  assert.match(fn, /!prodRow && hasSpecMaterials\(items.value\)/)
  assert.match(fn, /replaceSpecMaterials\(touch\(\), rows\)/)
  assert.match(panels, /sec.bar === '1\.关键物料列表'.*?!hasSpecMaterials\(items\)/)
})

const source = {
  产品编号: 'C-78-07', 单据编号: 'PI-1', detail: { items: [
    { 物料编号: ' A ', 物料名称: '滤芯', 尺寸规格: '10mm', 数量: 0 },
    { 物料编号: ' ' },
    { 物料编号: 'B', 数量: '0.05' },
  ] },
}
test('③ 产品精确匹配并按原顺序映射，跳过空行，保留零和小数', () => {
  const rows = productBomRows([{ ...source, 产品编号: 'C-78-070' }, source], 'C-78-07')
  assert.deepEqual(rows, [
    { 表区: '物料清单', 序号: '1', 物料编码: 'A', 物料名称: '滤芯', 规格参数: '10mm', 数量: '0' },
    { 表区: '物料清单', 序号: '2', 物料编码: 'B', 物料名称: '', 规格参数: '', 数量: '0.05' },
  ])
})

test('④ 真实空 BOM 与未授权、来源不唯一、无明细字段分开处理', () => {
  for (const candidates of [[], [source, source], [{ ...source, detail: {} }]]) {
    assert.equal(productBomRows(candidates, 'C-78-07'), null)
  }
  assert.equal(productBomRows([source], 'C-78-07', 'PI-2'), null)
  assert.deepEqual(productBomRows([{ ...source, detail: { children: [] } }], 'C-78-07'), [])
})

test('⑤ 占位行可补，手填任一格禁止补带', () => {
  const blank = { id: 1, 表区: '物料清单', 序号: '1' }
  assert.equal(hasSpecMaterials([blank]), false)
  for (const k of ['物料编码', '物料名称', '数量', '规格参数', '备注']) {
    assert.equal(hasSpecMaterials([{ ...blank, [k]: 0 }]), true)
  }
})

test('⑥ 整表重带改原数组，只替换物料，重复操作不加行', () => {
  const revision = { 表区: '修订记录' }
  const insp = { 表区: '检验要求' }
  const items = [revision, { 表区: '物料清单', 物料编码: '旧料' }, insp]
  const rows = productBomRows([source], 'C-78-07', 'PI-1')
  replaceSpecMaterials(items, rows)
  replaceSpecMaterials(items, rows)
  assert.deepEqual(items, [revision, insp, ...rows])
  replaceSpecMaterials(items, [])
  assert.deepEqual(items, [revision, insp])
})

test('⑦ 取数失败只提示、不抛(不能把已完成的产品编号引用回滚掉)', () => {
  const fn = fnBody(panels, 'carryBomFromProdBom', 4000)
  assert.match(fn, /try\s*\{/, '要有 try')
  assert.match(fn, /catch\s*\(/, '要有 catch')
  assert.match(fn, /ElMessage\.(warning|error|info)/, '失败要有提示')
})
