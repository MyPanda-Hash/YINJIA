import test from 'node:test'
import assert from 'node:assert/strict'
import { nextTick, reactive, watch } from 'vue'
import { useNewEntry, usePanelTabIdentity } from './panelTabIdentity.js'

const spec = '/panelx/list/RD_SPEC_DOC'
const panel = code => ({
  path: '/panelx/list/' + code, params: { panelCode: code }, meta: { operationName: '新增流程' }, query: {},
})

test('规格书切到桌面、其他单据再回来不触发切面板重置，关签重开才初始化', async () => {
  const route = reactive(panel('RD_SPEC_DOC'))
  const tabs = reactive({ tabs: [{ path: spec }] })
  const { panelCode, operationName } = usePanelTabIdentity(route, {}, tabs)
  const changes = []
  const stop = watch([panelCode, operationName], ([code]) => changes.push(code))
  for (const to of [
    { path: '/dashboard', params: {}, meta: {}, query: { operationName: '其他操作' } },
    panel('RD_INSP_PLAN'), panel('RD_SPEC_DOC'), panel('PU_ORDER'),
  ]) {
    Object.assign(route, to)
    await nextTick()
    assert.equal(panelCode.value, 'RD_SPEC_DOC')
    assert.equal(operationName.value, '新增流程')
  }
  assert.deepEqual(changes, [])
  tabs.tabs.pop()
  await nextTick()
  Object.assign(route, panel('RD_SPEC_DOC'))
  await nextTick()
  assert.deepEqual(changes, [undefined, 'RD_SPEC_DOC'])
  stop()
})

test('立项、产品信息、采购和自制检验互切，其他页面的参数不触发本页初始化', async () => {
  const panels = ['RD_APPROVAL', 'RD_PROD_INFO', 'PU_ORDER', 'QC_SELF_INSP'].map(panel)
  const tabs = { tabs: panels }
  const route = reactive({ ...panels[0] })
  const resets = []
  const stops = []
  for (const entry of panels) {
    Object.assign(route, entry)
    const self = entry.params.panelCode === 'QC_SELF_INSP'
    const { panelCode, operationName } = usePanelTabIdentity(route, self ? { panelCode: 'QC_INSP' } : {}, tabs)
    assert.equal(panelCode.value, self ? 'QC_INSP' : entry.params.panelCode)
    stops.push(watch([panelCode, operationName], () => resets.push(entry.path)))
    await nextTick()
  }
  for (const entry of panels) {
    Object.assign(route, entry)
    await nextTick()
  }
  assert.deepEqual(resets, [])
  stops.forEach(stop => stop())
})

test('独立表单切回仅当 code 真的变化时重新加载，新增表单保留空 code', async () => {
  const form = { ...panel('PU_ORDER'), path: '/panelx/form/PU_ORDER', query: { code: 'P1' } }
  const route = reactive({ ...form })
  const { panelCode, code, operationName } = usePanelTabIdentity(route, {}, { tabs: [form] })
  const loads = []
  const stop = watch([panelCode, code, operationName], () => loads.push(code.value))
  for (const to of [panel('SO_ORDER'), form, { ...form, query: { code: 'P2' } },
    { ...form, query: {} }, panel('RD_APPROVAL'), { ...form, query: {} }]) {
    Object.assign(route, to)
    await nextTick()
  }
  assert.deepEqual(loads, ['P2', undefined])
  stop()
})

test('新增入口只消费一次，普通回切、后台实例和指定单号都不新增', () => {
  const route = reactive(panel('PU_ORDER'))
  const links = []
  const take = useNewEntry(route, { replace: link => links.push(link) })
  route.query = { new: '1', prefillBatch: 'A' }
  assert.equal(take(), true)
  assert.equal(take(), false)
  assert.deepEqual(links[0].query, { new: undefined, prefillBatch: 'A' })
  Object.assign(route, { ...panel('SO_ORDER'), query: { new: '1' } })
  assert.equal(take(), false)
  Object.assign(route, panel('PU_ORDER'))
  for (const query of [links[0].query, { docNo: 'P2', new: '1' }, { focus: 'P2', new: '1' }]) {
    route.query = query
    assert.equal(take(), false)
  }
  route.query = { new: '1' }
  assert.equal(take(), true)
  assert.equal(links.length, 2)
})
