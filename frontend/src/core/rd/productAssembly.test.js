import test from 'node:test'
import assert from 'node:assert/strict'
import { automaticVersion, assemblyVersions, assemblyPatch } from './productAssembly.js'
import { recordSheetConfigs } from '../views/recordSheetConfigs.js'
import { en, ja } from '../../i18n/rdAssembly.js'

const row = {
  单据编号: 'A_V3', 版本号: 'V3', 产品名称: '机型甲', 子件编码: 'P',
  子件名称: '壳体', 子件规格: '50mm', 标准用量: 1.25,
}
const group = (...rows) => assemblyVersions({ 明细: rows })
const [one] = group(row)

test('组装清单按单号分组，同一物料两行保留顺序，用量零值不丢失', () => {
  const versions = group(row, { ...row, 标准用量: 0 }, { ...row, 子件编码: '' })
  assert.deepEqual(automaticVersion(versions).items, [
    { 序号: '1', 物料编号: 'P', 物料名称: '壳体', 尺寸规格: '50mm', 数量: '1.25' },
    { 序号: '2', 物料编号: 'P', 物料名称: '壳体', 尺寸规格: '50mm', 数量: '0' },
  ])
})

test('单版直接带入，多版本只自动选唯一默认版，重复默认或无默认交给用户选择', () => {
  const first = { ...row, 默认BOM: '是' }
  const second = { ...row, 单据编号: 'A_V2', 默认BOM: '是' }
  assert.equal(automaticVersion([]), null)
  assert.equal(automaticVersion([one]), one)
  assert.equal(automaticVersion(group(row, second)).doc, 'A_V2')
  assert.equal(automaticVersion(group(row, { ...second, 默认BOM: '否' })), null)
  assert.equal(automaticVersion(group(first, second)), null)
})

test('只含序号的预置行不用确认，已有任意一项资料需要确认', () => {
  const head = { detail: { items: [{ 序号: 1 }] } }
  assert.deepEqual(assemblyPatch(head, one), { name: '机型甲', items: one.items, confirm: false })
  assert.equal(assemblyPatch({ ...head, 产品名称: '人工改名' }, one).confirm, true)
  head.detail.items[0].尺寸规格 = '保留原规格'
  assert.equal(assemblyPatch(head, one).confirm, true)
  assert.equal(head.detail.items[0].尺寸规格, '保留原规格')
})

test('无清单时只补商品名称，相同内容不重建行主键', () => {
  const head = { detail: { items: [{ id: 100, ...one.items[0] }] } }
  assert.deepEqual(assemblyPatch(head, null, '商品名称'), { name: '商品名称', items: null, confirm: false })
  assert.deepEqual(assemblyPatch(head, null), { name: null, items: null, confirm: false })
  assert.deepEqual(assemblyPatch({ ...head, 产品名称: one.name }, one), { name: null, items: null, confirm: false })
})

test('只有产品信息表的产品编号触发带入，四个标准库下拉继续可用，性能字段可填满千字', () => {
  const pairs = recordSheetConfigs.RD_PROD_INFO.sections.flatMap(s => s.rows.flatMap(r => r.pairs || []))
  assert.deepEqual(pairs.filter(p => p.assemblySource).map(p => p.key), ['产品编号'])
  assert.deepEqual(pairs.filter(p => p.type === 'select').map(p => p.key), ['产品管控等级', '产品功能类别', '产品形态', '应用场景'])
  assert.equal(recordSheetConfigs.RD_SPEC_DOC.cover.fields.find(f => f.key === '产品主要性能').max, 1000)
  assert.deepEqual(Object.keys(en), Object.keys(ja))
})
