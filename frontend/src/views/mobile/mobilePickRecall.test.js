import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, compileScript } from 'vue/compiler-sfc'
import { reactive } from 'vue'
import { acknowledgeRecalls, pendingRecalls, recallScope } from '../../business/mobilePickRecall.js'

const first = { 台账id: 10, 轮次id: 21, 轮次: 1, 领料单号: 'PI-001', 工单号: 'GD-1', 工单行号: 1 }
const second = { ...first, 轮次id: 22, 轮次: 2, 领料单号: 'PI-002' }
const other = { ...first, 台账id: 11, 轮次id: 23, 领料单号: 'PI-003', 工单行号: 2, 完成方式: '结单' }
const rows = [first, second, other, first, null, {}, { ...first, 轮次id: null }]

test('同台账的退回合并展示，明细只收当前单据，确认不影响其他台账、账号及账套', () => {
  const scope = recallScope('/api', 'YJ_TEST', 'A')
  assert.deepEqual(pendingRecalls(rows, ''), [])
  const groups = pendingRecalls(rows, scope)
  assert.deepEqual(groups.map(g => g.rounds), [[first, second], [other]])
  assert.deepEqual(pendingRecalls(rows, scope, 11), [groups[1]])
  acknowledgeRecalls([groups[0]], scope)
  assert.deepEqual(pendingRecalls(rows, scope), [groups[1]])
  assert.equal(pendingRecalls([{ ...first, 轮次id: 24 }], scope).length, 1)
  for (const fresh of [recallScope('/api', 'YJ', 'A'), recallScope('/api', 'YJ_TEST', 'B'), recallScope('another/api', 'YJ_TEST', 'A')]) {
    assert.deepEqual(pendingRecalls(rows, fresh), groups)
  }
})

function page(name) {
  const source = readFileSync(new URL(`./${name}.vue`, import.meta.url), 'utf8')
  const { descriptor } = parse(source)
  compileScript(descriptor, { id: name, inlineTemplate: true })
  return descriptor
}

test('列表和发料详情接入提醒，保留未保存输入并拦截旧版写入', () => {
  assert.match(page('MobilePickList').template.content, /<PickRecallNotice[^>]*@open="openDoc"/)
  const detail = page('MobilePickDoc')
  assert.match(detail.template.content, /<PickRecallNotice v-if="!readOnly[^>]*:doc-id="docId"/)
  assert.match(detail.scriptSetup.content, /if \(editing.value\) recallStale.value = true\s+else loadDoc\(\)/)
  assert.match(detail.scriptSetup.content, /const rowLocked = computed\(.+recallStale.value/)
})

test('发料页前台轮询，后台中断，回前台重查，已确认不重复提醒，跨账号不显示旧响应', async () => {
  // 用真实组件的 setup 验证切换及事件，只替换路由外壳、网络和浏览器环境。
  const source = compileScript(page('PickRecallNotice'), { id: 'notice' }).content
    .replace(/import .* from 'vue'/, `import { computed, ref, watch } from "${import.meta.resolve('vue')}"
      const onActivated = on => {}, onMounted = onActivated, onDeactivated = onActivated, onBeforeUnmount = onActivated`)
    .replace("import { useUserStore } from '@/stores/user'", `const useUserStore = () => ({ token:'one', account:'C', factory:{ code:'YJ_TEST' } })`)
    .replace("import request from '@core/request'", 'export const request = { defaults: { baseURL: "/api" } }')
    .replace("import { unwrapStrict } from '@core/panel-engine'", 'const unwrapStrict = res => res.data')
    .replace("import { tt } from '@/i18n'", `const tt = s => s
      export const document = new EventTarget(), window = new EventTarget(), localStorage = { token: 'one', getItem() { return this.token } }`)
    .replace("'@/business/mobilePickRecall'", JSON.stringify(import.meta.resolve('../../business/mobilePickRecall.js')))
  const { default: notice, request, document, localStorage } = await import('data:text/javascript,' + encodeURIComponent(source))
  const events = []
  const calls = []
  request.get = (url, options) => new Promise(resolve => calls.push({ url, ...options, resolve }))
  const props = reactive({ docId: 10, busy: true })
  const state = notice.setup(props, { expose() {}, emit: (...args) => events.push(args) })
  const visibility = hidden => { document.hidden = hidden; document.dispatchEvent(new Event('visibilitychange')) }
  const reply = async call => { call.resolve({ data: rows }); await Promise.resolve() }
  try {
    state.start()
    assert.equal(calls.length, 0)
    props.busy = false
    visibility(false)
    assert.equal(calls[0].url, '/px/mobilePick/recalls')
    assert.deepEqual(calls[0].params, { id: 10 })
    visibility(true)
    assert.equal(calls[0].signal.aborted, true)
    await reply(calls[0])
    assert.equal(state.groups.value.length, 0)
    visibility(false)
    await reply(calls[1])
    assert.equal(state.groups.value.length, 1)
    assert.equal(state.groups.value[0].rounds.length, 2)
    state.dismiss()
    assert.deepEqual(events, [['visible', true], ['visible', false], ['reload']])
    state.stop()
    state.start()
    await reply(calls[2])
    assert.equal(state.groups.value.length, 0)
    props.docId = undefined
    await Promise.resolve()
    assert.deepEqual(calls[3].params, {})
    localStorage.token = 'another'
    await reply(calls[3])
    assert.equal(state.groups.value.length, 0)
  } finally {
    state.stop()
  }
})
