/**
 * workOrderProgressQc.test.js —— 看板「检验提示」拆分的回归钉子(2026-12-07)。
 *
 * 用户口径:「提示能不能更加明细，并把这个首件检验和出货检验（功能）分开处理」。
 * 改造前一道工序只有一句「待品质检验: 成型」,首件检验与出货检验(功能)挤成同一个"成型"。
 * 本文件钉住**纯逻辑**:逐单明细行、按类型分组的徽标、旧类型名的显示归一。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  docQcState,
  inspTypeLabel,
  inspTypeShort,
  pendingInspDocLines,
  stepTypeBadges,
} from './workOrderProgressQc.js'

const doc = (o) => ({
  检验单号: '',
  检验类型: '',
  单据状态: '',
  结论: '',
  ...o,
})

test('① 单据状态 → 品质状态:草稿=待检验、审批中=待审核、已审核按结论', () => {
  assert.equal(docQcState(doc({ 单据状态: '草稿' })), '待检验')
  assert.equal(docQcState(doc({ 单据状态: '审批中' })), '待审核')
  assert.equal(docQcState(doc({ 单据状态: '已审核', 结论: '合格' })), '合格')
  assert.equal(docQcState(doc({ 单据状态: '已审核', 结论: '不合格' })), '不合格')
  // 已审核但没有结论:按合格算(与看板既有「已审核=检完」口径一致)
  assert.equal(docQcState(doc({ 单据状态: '已审核' })), '合格')
  // 已作废/缺状态:不进提示
  assert.equal(docQcState(doc({ 单据状态: '已作废' })), '')
  assert.equal(docQcState(null), '')
})

test('② 旧类型名只改显示,数据键不动', () => {
  assert.equal(inspTypeLabel('制程检验'), '出货检验（功能）')
  assert.equal(inspTypeLabel('组装成品检验'), '出货检验表观')
  assert.equal(inspTypeLabel('首件检验'), '首件检验')
  assert.equal(inspTypeShort('制程检验'), '功能')
  assert.equal(inspTypeShort('首件检验'), '首件')
  assert.equal(inspTypeShort('出货检验表观'), '表观')
})

test('③ 提示条逐单:首件与出货检验(功能)各一行,不再压成"成型"一句话', () => {
  const steps = [
    { 工序: '投料', 检验: undefined },
    {
      工序: '成型',
      检验: {
        状态: '待审核',
        单据: [
          doc({ 检验单号: 'SJ-2026-12-0004', 检验类型: '首件检验', 单据状态: '草稿' }),
          doc({ 检验单号: 'ZC-2026-12-0009', 检验类型: '制程检验', 单据状态: '审批中' }),
        ],
      },
    },
  ]
  const lines = pendingInspDocLines(steps)
  assert.equal(lines.length, 2, '两张单各一行')
  assert.deepEqual(lines.map((l) => l.单号), ['SJ-2026-12-0004', 'ZC-2026-12-0009'])
  assert.deepEqual(lines.map((l) => l.状态), ['待检验', '待审核'])
  assert.deepEqual(lines.map((l) => l.类型名), ['首件检验', '出货检验（功能）'])
  assert.deepEqual(lines.map((l) => l.工序), ['成型', '成型'])
})

test('④ 已审核的检验单不进提示(不会重复催)', () => {
  const steps = [
    {
      工序: '成型',
      检验: {
        单据: [
          doc({ 检验单号: 'SJ-1', 检验类型: '首件检验', 单据状态: '已审核', 结论: '合格' }),
          doc({ 检验单号: 'ZC-1', 检验类型: '制程检验', 单据状态: '草稿' }),
        ],
      },
    },
  ]
  const lines = pendingInspDocLines(steps)
  assert.deepEqual(lines.map((l) => l.单号), ['ZC-1'])
})

test('⑤ 环下徽标按类型拆:首件一枚、功能一枚,各自状态与单号', () => {
  const step = {
    工序: '成型',
    检验: {
      单据: [
        doc({ 检验单号: 'SJ-2026-12-0004', 检验类型: '首件检验', 单据状态: '草稿' }),
        doc({ 检验单号: 'ZC-2026-12-0009', 检验类型: '制程检验', 单据状态: '草稿' }),
      ],
    },
  }
  const badges = stepTypeBadges(step)
  assert.equal(badges.length, 2, '两种类型各一枚')
  assert.deepEqual(badges.map((b) => b.类型名), ['首件检验', '出货检验（功能）'])
  assert.deepEqual(badges.map((b) => b.短名), ['首件', '功能'])
  assert.deepEqual(badges.map((b) => b.状态), ['待检验', '待检验'])
  assert.deepEqual(badges.map((b) => b.单号), ['SJ-2026-12-0004', 'ZC-2026-12-0009'])
})

test('⑥ 同类型多张:状态按 不合格 > 待审核 > 待检验 > 合格 聚合', () => {
  const mk = (states) => ({ 工序: '成型', 检验: { 单据: states.map((s, i) => doc({ 检验单号: `ZC-${i}`, 检验类型: '制程检验', ...s })) } })
  assert.equal(stepTypeBadges(mk([{ 单据状态: '已审核', 结论: '合格' }, { 单据状态: '草稿' }]))[0].状态, '待检验')
  assert.equal(stepTypeBadges(mk([{ 单据状态: '已审核', 结论: '合格' }, { 单据状态: '审批中' }]))[0].状态, '待审核')
  assert.equal(stepTypeBadges(mk([{ 单据状态: '已审核', 结论: '不合格' }, { 单据状态: '草稿' }]))[0].状态, '不合格')
  assert.equal(stepTypeBadges(mk([{ 单据状态: '已审核', 结论: '合格' }]))[0].状态, '合格')
})

test('⑦ 没单据 / 结构不对:返回空数组,由界面回退(不抛错)', () => {
  assert.deepEqual(stepTypeBadges({ 工序: '组装', 检验: { 状态: '待检验' } }), [])
  assert.deepEqual(stepTypeBadges({}), [])
  assert.deepEqual(stepTypeBadges(null), [])
  assert.deepEqual(pendingInspDocLines(undefined), [])
  assert.deepEqual(pendingInspDocLines([{ 工序: '成型', 检验: { 单据: 'oops' } }]), [])
})

test('⑧ 工序判「待检验」却一张单都没挂上:仍保留一行提示(拆明细不能把缺失吞掉)', () => {
  const steps = [{ 工序: '成型', 检验: { 状态: '待检验', 单据: [] } }]
  const lines = pendingInspDocLines(steps)
  assert.equal(lines.length, 1, '缺单也要提示,与改造前「待品质检验: 成型」信息量一致')
  assert.equal(lines[0].工序, '成型')
  assert.equal(lines[0].状态, '待检验')
  assert.equal(lines[0].类型名, '', '没有类型/单号时不猜该补哪类')
  assert.equal(lines[0].单号, '')
  // 该工序「合格」或缺状态则不出提示
  assert.deepEqual(pendingInspDocLines([{ 工序: '成型', 检验: { 状态: '合格', 单据: [] } }]), [])
  assert.deepEqual(pendingInspDocLines([{ 工序: '成型', 检验: { 状态: '未开始', 单据: [] } }]), [])
})
