import test from 'node:test'
import assert from 'node:assert/strict'
import { recordSheetConfigs } from '../views/recordSheetConfigs.js'
import { changedGroups, editableGroups, groupTitle, recordExportHeaders } from './recordGroupLabels.js'
import { SAMPLE_SHEET_GROUPS } from './sampleCols.js'

const meta = {
  editableRowLabels: ['自来水', ...SAMPLE_SHEET_GROUPS.map(g => '父表头：' + g.label)],
  rowLabels: { '父表头：出水含量（ug/L）': '出水读数（ug/L）', 自来水: '旧水质行' },
}

test('父表头包含固定和自建分组，去重且不影响旧水质行，清空别名可恢复原名', () => {
  const groups = editableGroups(meta, [{ colGroup: '去除率%' }, { colGroup: '自建组' }, { colGroup: '自建组' }])
  assert.deepEqual(groups.map(g => g.title), [...SAMPLE_SHEET_GROUPS.map(g => g.label), '自建组'])
  assert.deepEqual(changedGroups(groups), [])
  groups[1].name = '  '
  groups[3].name = ' 新名字 '
  assert.deepEqual(changedGroups(groups), [
    { key: '父表头：出水含量（ug/L）', name: '' }, { key: '父表头：自建组', name: '新名字' },
  ])
  assert.equal(groupTitle(meta, '出水含量（ug/L）', () => '不应翻译用户别名'), '出水读数（ug/L）')
  assert.equal(groupTitle(meta, '去除率%', () => 'Removal rate'), 'Removal rate')
})

test('导出沿用纸面父表头和子列，流速和压力共用一组，原字段名保持不变', () => {
  const keys = ['测试日期', '压力（PSI)样品2', '流速（L/min)样品2', '出水含量（ug/L）样品1']
  const fields = keys.map(dataName => ({ dataName }))
  const result = recordExportHeaders('RD_FILTER_EFF', [], fields, meta, s => s)
  assert.deepEqual(result, [keys[0], SAMPLE_SHEET_GROUPS[0].label + ' · ' + keys[1],
    SAMPLE_SHEET_GROUPS[0].label + ' · ' + keys[2], '出水读数（ug/L） · ' + keys[3]])
  assert.deepEqual(fields.map(f => f.dataName), keys)
})

test('跨列表头和共用数据键的矿化分段独立处理，避免把所有指标都标成最后一项', () => {
  const exportNames = (p, keys) => recordExportHeaders(p, recordSheetConfigs[p].dataTables,
    keys.map(code => ({ code })), { rowLabels: { '父表头：离子分析（mg/L)': '离子' } }, s => s)
  assert.deepEqual(exportNames('RD_ALKALINE', ['钠', '镁']), ['离子 · 钠', '离子 · 镁'])
  assert.deepEqual(exportNames('RD_RO_PROTECT', ['衰减率']), ['流速衰减 · 衰减率'])
  assert.deepEqual(exportNames('RD_MINERAL', ['指标', 'RO出水']), ['指标', 'RO出水'])
})
