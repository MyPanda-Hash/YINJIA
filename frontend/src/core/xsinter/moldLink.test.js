import test from 'node:test'
import assert from 'node:assert/strict'
import { availableMolds, matchMold, moldPatch, workshopMolds, workshopPatch, toleranceOptions, toleranceName } from './moldLink.js'
import { recordSheetConfigs } from '../views/recordSheetConfigs.js'

const shared = {
  车间: '1/3', 炭棒尺寸: '45*25', 外模规格: '44.5', 中心杆规格: '24.5',
  炭棒外径尺寸: '45', 炭棒内径尺寸: '25', 炭棒外径公差: '±0.5', 炭棒内径公差: '+0.5-1',
}
const rows = availableMolds({ data: { list: [{ detail: { prod_mold: [
  { ...shared }, { ...shared, 车间: '1#', 炭棒尺寸: '45*22', 炭棒内径尺寸: '22', 中心杆规格: '23' },
  { ...shared, 车间: '2' }, { ...shared, 停用: true }, { ...shared, 炭棒外径尺寸: '' },
] } }] } })
const libs = {
  炭棒外径公差: toleranceOptions([{ content: '±1', enabled: true, seq: 0 }, { content: '±0.6', enabled: 0, seq: 10 }]),
  炭棒内径公差: toleranceOptions([{ content: '±1', enabled: true, seq: 10 }, { content: '±0.6', enabled: 0, seq: 0 }]),
}

test('空车间不显示全部模具，未建档不跨车间兜底，停用和缺尺寸行不显示', () => {
  assert.equal(rows.length, 3)
  for (const key of ['', null, 'D05', '5#']) assert.deepEqual(workshopMolds(rows, key), [])
  assert.deepEqual(workshopMolds(rows, '1#'), rows.slice(0, 2))
  assert.deepEqual(workshopMolds(rows, '03#车间'), [rows[0]])
  assert.deepEqual(workshopMolds(rows, '2'), [rows[2]])
})

test('选中一整套，外径设置默认而内径沿用模具公差，保留原符号', () => {
  assert.deepEqual(moldPatch(rows[0], libs), { 炭棒外径: '45', 炭棒内径: '25', 模具出料口内径: '44.5',
    中心杆外径: '24.5', 炭棒外径公差: '±1', 炭棒内径公差: '+0.5-1' })
  assert.equal(moldPatch(rows[0], {}).炭棒外径公差, '±0.5')
  assert.equal(libs.炭棒外径公差.length, 1)
  assert.equal(toleranceName('xsinter.id.tol'), '炭棒内径公差')
  assert.equal(toleranceName('mold.workshop'), undefined)
})

test('只凭同一外径不选第一条，双径数值相同可匹配，同规格多套时再比出料口和中心杆', () => {
  const head = { 炭棒外径: '45.0', 炭棒内径: '25' }
  assert.equal(matchMold(rows, { 炭棒外径: 45 }), null)
  assert.equal(matchMold(rows.slice(0, 2), head), rows[0])
  const twins = [rows[0], { ...rows[0], 模具尺寸: '45.5' }]
  assert.equal(matchMold(twins, head), null)
  assert.equal(matchMold(twins, { ...head, 模具出料口内径: '45.5', 中心杆外径: '24.5' }), twins[1])
})

test('切换车间保留手输及历史规格，撤掉上一车间自动填入且不再匹配的参数', () => {
  const auto = moldPatch(rows[0], libs)
  const edited = { ...auto, 炭棒内径公差: '+0.4-0.2' }
  assert.deepEqual(workshopPatch(edited, [], libs, auto), { 模具出料口内径: '', 中心杆外径: '' })
  assert.deepEqual(workshopPatch(edited, [], libs), {})
  const patch = workshopPatch({ 炭棒外径: '45', 炭棒内径: '25', 炭棒内径公差: '0' }, [rows[0]], libs)
  assert.deepEqual(patch, { 模具出料口内径: '44.5', 中心杆外径: '24.5', 炭棒外径公差: '±1' })
})

test('X 烧结成型管控四格与产品基本信息共用内外径，独立表格保持 780 像素', () => {
  const sheet = recordSheetConfigs.RD_X_SINTER
  const sec = sheet.sections.find(s => s.bar === '成型管控要求')
  assert.equal(sec.cols.reduce((a,b) => a+b), 780)
  assert.deepEqual(sec.rows[1].grid.filter(c => c.type === 'xMold').map(c => c.key),
    ['炭棒外径', '炭棒外径公差', '炭棒内径', '炭棒内径公差'])
  assert.equal(sheet.sections[0].rows[1].grid.find(c => c.key === '生产车间').xWorkshop, true)
})

test('计算器重新填入保留其模具参数和手输公差，更新上一套模具自动带入的公差', () => {
  const auto = moldPatch(rows[0], {})
  const head = { ...auto, 炭棒外径公差: '±0.25', 炭棒内径: 22 }
  const other = { ...rows[1], 炭棒内径公差: '±0.8' }
  assert.deepEqual(workshopPatch(head, [other], {}, auto, true), { 炭棒内径公差: '±0.8' })
})
