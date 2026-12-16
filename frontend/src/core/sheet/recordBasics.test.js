import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { recordSheetConfigs } from '../views/recordSheetConfigs.js'
import { recordBasicRows, resizeRecordSamples, sampleCountOf } from './recordBasics.js'

const fixture = JSON.parse(readFileSync(new URL('../views/rdPanelLabels.fixture.json', import.meta.url), 'utf8'))
const panels = ['RD_FILTER_EFF', 'RD_ALKALINE', 'RD_ANTIBACT', 'RD_MINERAL', 'RD_DROP_PREC',
  'RD_SCALE', 'RD_SOAK', 'RD_RO_PROTECT']

test('八张记录表共用基本信息，所有样品列和单值行均有真实字段', () => {
  for (const p of panels) {
    const rows = recordBasicRows(p)
    assert.deepEqual(rows.map((r) => r.label), ['测试目的/背景', '规格', '样品配方', '样品信息', '测试要求', '测试标准', '测试时间', '本次实验目的'], p)
    const keys = ['样品数', ...rows.flatMap((r) => r.sample ? [1, 2, 3, 4, 5, 6].map((n) => r.key + n) : [r.key])]
    for (const k of keys) assert.ok(fixture[p].labels.includes(k), p + ' 缺字段 ' + k)
    assert.equal(new Set(keys).size, 19, p)
    assert.ok(!recordSheetConfigs[p]?.sections?.some((s) => s.bar === '1.基本信息'), p)
  }
  assert.deepEqual(recordBasicRows('RD_EXTRA_REC_FILE'), [])
})

test('沿用原表规格和目的数据键，测试条件和项目名称可继续编辑', () => {
  assert.equal(recordBasicRows('RD_MINERAL')[7].key, '本次试验目的')
  assert.equal(recordBasicRows('RD_ALKALINE')[1].key, '炭棒尺寸')
  assert.equal(recordBasicRows('RD_RO_PROTECT')[1].key, '产品名/规格')
  assert.equal(recordBasicRows('RD_DROP_PREC')[6].key, '本次测试时间')
  assert.equal(recordSheetConfigs.RD_RO_PROTECT.sections[1].rows[0].key, '项目名称')
  assert.deepEqual(recordSheetConfigs.RD_SCALE.sections[0].rows[0].cells.map(c => c.key), ['特殊配方1', '特殊配方2', '特殊配方3'])
})

test('样品列只允许 2 至 6 列，缩列仅清当前表对应的数据', () => {
  assert.equal(sampleCountOf({}), 2)
  assert.equal(sampleCountOf({ 样品数: '99' }), 6)
  for (const p of panels) {
    const head = { 样品信息2: '保留', 样品信息3: '减去', 样品配方3: '减去', 特殊配方3: '保留',
      测试装置及编号3: '滤效专属', detail: { items: [{ '去除率%样品3': '滤效专属' }] } }
    assert.equal(resizeRecordSamples(p, head, -1), false)
    for (let n = 3; n <= 6; n++) {
      assert.ok(resizeRecordSamples(p, head, 1))
      assert.equal(head.样品数, String(n))
    }
    assert.equal(resizeRecordSamples(p, head, 1), false)
    for (let n = 5; n >= 2; n--) assert.ok(resizeRecordSamples(p, head, -1))
    assert.equal(head.样品信息2, '保留')
    assert.equal(head.样品信息3, '')
    assert.equal(head.样品配方3, '')
    assert.equal(head.特殊配方3, '保留')
    assert.equal(head.测试装置及编号3, p === 'RD_FILTER_EFF' ? '' : '滤效专属')
    assert.equal(head.detail.items[0]['去除率%样品3'], p === 'RD_FILTER_EFF' ? '' : '滤效专属')
  }
})
