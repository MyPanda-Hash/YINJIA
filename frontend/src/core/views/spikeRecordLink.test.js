import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { computed, nextTick, reactive, shallowRef, watch } from 'vue'
import { docNoOf } from '../panel/docFocus.js'
import { canViewPanel } from '../auth/panelAccess.js'
import { recordPanelCodes, recordPanelName } from '../sheet/recordBasics.js'
import { groupRows } from '../panel/recordGroup.js'
import en from '../../i18n/locales/en.js'
import ja from '../../i18n/locales/ja.js'

const component = readFileSync(new URL('./SpikeRecordLink.vue', import.meta.url), 'utf8')
const sheet = readFileSync(new URL('./RecordSheetPanels.vue', import.meta.url), 'utf8')
const script = component.slice(component.indexOf('const panel = computed'), component.indexOf('</script>'))

function setup(editable = true) {
  const props = reactive({ row: { id: 7, 项目名称: '自填项目', 项目归属: '除铅', 硫酸镁: '2.3' }, editable })
  const user = reactive({ visiblePanels: ['RD_FILTER_EFF', 'RD_SOAK'] })
  const events = []
  const env = {
    props, user, computed, watch, shallowRef, canViewPanel, recordPanelCodes, docNoOf, tt: key => key,
    emit: (...args) => events.push(args), ElMessage: { warning: msg => events.push(['warning', msg]) },
  }
  const api = new Function(...Object.keys(env), script +
    '\nreturn { choices, pick, field, beginPick, changePanel, confirm, apply, openRecord }')(...Object.values(env))
  return { props, user, events, ...api }
}

test('加标水选一张记录，仅写当前行的面板及编号，切换项目后可重找、改选和解除', () => {
  const p = setup()
  const row = p.props.row
  const original = { ...row }
  const other = { id: 12, 项目归属: '除汞', 数据记录面板: 'RD_SOAK', 数据记录单号: 'SK-2' }
  const items = [row, other]
  p.beginPick()
  assert.deepEqual(p.choices.value, ['RD_FILTER_EFF', 'RD_SOAK'])
  assert.equal(p.field.value.refPanel, 'RD_FILTER_EFF')
  assert.equal(p.field.value.singleRef, true)
  p.changePanel('RD_ANTIBACT')
  assert.equal(p.field.value.refPanel, 'RD_FILTER_EFF')
  p.confirm([{ 编号: 'FE-1' }, { 编号: 'FE-2' }])
  assert.deepEqual(row, original)
  p.confirm([{ 编号: 'FE-1', 文档编号: 'DT-01', 项目名称: '不得覆盖' }])
  assert.deepEqual(row, { ...original, 数据记录面板: 'RD_FILTER_EFF', 数据记录单号: 'FE-1' })
  assert.equal(groupRows(items, '项目归属', '除汞')[0].数据记录单号, 'SK-2')
  assert.equal(groupRows(items, '项目归属', '除铅')[0].数据记录单号, 'FE-1')
  p.openRecord()
  assert.deepEqual(p.events, [['dirty'], ['open-file', { panel: 'RD_FILTER_EFF', docNo: 'FE-1' }]])
  p.beginPick()
  p.changePanel('RD_SOAK')
  assert.equal(p.field.value.refPanel, 'RD_SOAK')
  p.confirm([{ 单据编号: 'SK-9' }])
  assert.deepEqual(row, { ...original, 数据记录面板: 'RD_SOAK', 数据记录单号: 'SK-9' })
  p.apply('', '')
  assert.deepEqual(row, { ...original, 数据记录面板: '', 数据记录单号: '' })
})

test('参照期间切换项目、撤销权限或转只读不回填错行，已存的关联仍可定位', async () => {
  const p = setup()
  p.beginPick()
  const prior = p.props.row
  p.props.row = { 项目归属: '除汞' }
  p.confirm([{ 编号: 'FE-5' }])
  await nextTick()
  assert.equal(p.pick.value, null)
  assert.equal(p.props.row.数据记录单号, undefined)
  assert.equal(prior.数据记录单号, undefined)
  p.beginPick()
  p.user.visiblePanels = []
  p.confirm([{ 编号: 'FE-5' }])
  assert.deepEqual(p.events, [])
  const locked = setup(false)
  Object.assign(locked.props.row, { 数据记录面板: 'RD_FILTER_EFF', 数据记录单号: 'FE-7' })
  locked.beginPick()
  locked.apply('', '')
  assert.equal(locked.pick.value, null)
  locked.openRecord()
  assert.deepEqual(locked.events, [['open-file', { panel: 'RD_FILTER_EFF', docNo: 'FE-7' }]])
})

test('模板无项目名称时仍有入口；关联控件不改变打印表头，英日词条齐备', () => {
  const start = sheet.indexOf('const spikeLinkColumn = computed(')
  const part = sheet.slice(start, sheet.indexOf('const spikeLinkReady', start))
  const key = cols => new Function('computed', 'cfg', 'visCols', part + '\nreturn spikeLinkColumn.value')(
    computed, { value: {} }, () => cols.map(key => ({ key })))
  assert.equal(key(['测试日期', '项目名称']), '项目名称')
  assert.equal(key(['定制指标', '测试工位']), '定制指标')
  assert.match(sheet, /SpikeRecordLink v-if="isSpikeWater && c.key === spikeLinkColumn"/)
  assert.match(component, /spike-record-link no-print/)
  assert.match(component, /body\.approval-printing \.spike-record-link/)
  assert.match(component, /skip-audit-filter/)
  const keys = [...recordPanelCodes.map(recordPanelName), '关联数据记录表', '数据记录面板', '数据记录单号', '解除关联', '更换']
  for (const key of keys) for (const lang of [en, ja]) assert.ok(lang.biz[key], key)
})
