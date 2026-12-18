import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, compileScript } from 'vue/compiler-sfc'
import { reactive, nextTick } from 'vue'
import { buildSaveDocPayload, checkMixParams } from '../../business/mixScan.js'
import { localMinute, mixTimeDraft, mixTimeKey } from './mixTime.js'

const order = { 工单号: 'GD-1', 工单行号: 1, 已混批次: 2 }
const key = mixTimeKey('YJ_TEST', 'A', order)
const first = '2026-12-17 23:59'
const next = '2026-12-18 00:02'

function session() {
  const values = new Map()
  return () => ({
    getItem: k => values.get(k) ?? null,
    setItem: (k, v) => values.set(k, v),
    removeItem: k => values.delete(k),
  })
}

test('手机时间按本地年月日和时分取值，跨夜不丢日期，不四舍五入到下一分钟', () => {
  assert.equal(localMinute(new Date(2026, 11, 17, 23, 59, 59)), first)
  assert.equal(localMinute(new Date(2026, 11, 18, 0, 2, 0)), next)
  assert.equal(localMinute(new Date(2027, 0, 5, 7, 9, 0)), '2027-01-05 07:09')
})

test('未手改时开始取本锅首秤时间，刷新不填结束时间，手选后提交保留跨夜日期', () => {
  const draft = mixTimeDraft(session())
  const opened = '2026-12-17 23:50'
  assert.deepEqual(draft.load(key, '', opened), { 开始时间: opened, 结束时间: '' })
  const scan = '2026-12-17T23:59:28'
  assert.deepEqual(draft.load(key, scan, next), { 开始时间: first, 结束时间: '' })
  assert.deepEqual(checkMixParams(draft.load(key, scan, next)).missing, ['结束时间'])
  draft.edit('结束时间', next)
  const values = draft.load(key, scan, '2026-12-18 00:10')
  assert.equal(checkMixParams(values).ok, true)
  const payload = buildSaveDocPayload({ order, params: values })
  assert.equal(payload.开始时间, first)
  assert.equal(payload.结束时间, next)
})

test('同一分钟手动取时也要保留，刷新只更新未改项，清空不能回填或提交', () => {
  const cache = session()
  const draft = mixTimeDraft(cache)
  draft.load(key, '', first)
  draft.edit('开始时间', first)
  assert.deepEqual(draft.load(key, next, next), { 开始时间: first, 结束时间: '' })
  draft.edit('结束时间', '2026-12-17 23:58')
  const reload = mixTimeDraft(cache)
  assert.equal(checkMixParams(reload.load(key, next, next)).reason, 'end-before-start')
  reload.edit('开始时间', next)
  assert.equal(reload.load(key, next, next).结束时间, '2026-12-17 23:58')
  reload.edit('结束时间', '')
  assert.deepEqual(checkMixParams(reload.load(key, next, next)).missing, ['结束时间'])
  reload.edit('结束时间', next)
  assert.equal(checkMixParams(reload.load(key, next, next)).ok, true)
})

test('手动时间按账套、账号、工单行、锅次隔离，提交清理本锅', () => {
  const cache = session()
  const draft = mixTimeDraft(cache)
  draft.load(key, '', first)
  draft.edit('开始时间', first)
  draft.edit('结束时间', first)
  for (const other of [
    mixTimeKey('YJ', 'A', order), mixTimeKey('YJ_TEST', 'B', order),
    mixTimeKey('YJ_TEST', 'A', { ...order, 工单号: 'GD-2' }),
    mixTimeKey('YJ_TEST', 'A', { ...order, 工单行号: 2 }),
    mixTimeKey('YJ_TEST', 'A', { ...order, 已混批次: 3 }),
  ]) {
    assert.deepEqual(draft.load(other, '', next), { 开始时间: next, 结束时间: '' })
  }
  assert.deepEqual(draft.load(key, next, next), { 开始时间: first, 结束时间: first })
  draft.complete()
  assert.equal(cache().getItem(key), null)
})

test('浏览器禁用缓存时仍可手动取时和提交', () => {
  const draft = mixTimeDraft(() => { throw new Error('disabled') })
  draft.load(key, '', first)
  draft.edit('开始时间', first)
  assert.equal(draft.load(key, next, next).结束时间, '')
  draft.edit('结束时间', next)
  assert.deepEqual(draft.load(key, next, next), { 开始时间: first, 结束时间: next })
  draft.complete()
})

test('只有开始时间整格取时，结束时间两处入口只展开手动选择器', async () => {
  const page = readFileSync(new URL('./MobileMixDoc.vue', import.meta.url), 'utf8')
  const field = readFileSync(new URL('./MixTimeField.vue', import.meta.url), 'utf8')
  assert.equal(page.match(/<MixTimeField v-model="params\.(?:开始|结束)时间"/g)?.length, 2)
  assert.match(page, /<MixTimeField v-model="params.开始时间" allow-now /)
  assert.equal(page.match(/allow-now/g)?.length, 1)
  assert.doesNotMatch(page + field, /<el-date-picker/)

  // 在 Node 内编译实际 SFC，仅替换翻译服务和时钟，直接触发渲染后的按钮和输入事件。
  const { descriptor } = parse(field)
  const source = compileScript(descriptor, { id: 'mix-time', inlineTemplate: true }).content
    .replace(/from ['"]vue['"]/g, `from "${import.meta.resolve('vue')}"`)
    .replace("import { tt } from '@/i18n'", 'const tt = s => s')
    .replace("import { localMinute } from './mixTime.js'", `const times = ['${first}', '${next}']; const localMinute = () => times.shift()`)
  const { default: component } = await import('data:text/javascript,' + encodeURIComponent(source))
  const props = reactive({ modelValue: first, label: '开始时间', allowNow: true })
  const calls = []
  const render = component.setup(props, { emit(event, value) {
    assert.equal(event, 'update:modelValue')
    calls.push(value)
    props.modelValue = value
  } })
  const cache = []
  const tree = () => render({}, cache).children
  const [now, adjust] = tree()[0].children
  assert.deepEqual(now.children.map(n => n.props.class), ['mt-label', 'mt-value'])
  now.props.onClick()
  now.props.onClick()
  await nextTick()
  assert.deepEqual(calls, [first, next])
  adjust.props.onClick()
  const [date, time] = tree()[1].children.map(label => label.children.find(n => n.type === 'input').props)
  assert.deepEqual([date.type, date.value, time.type, time.value, time.step], ['date', '2026-12-18', 'time', '00:02', '60'])
  time.onInput({ target: { value: '02:00' } })
  await nextTick()
  date.onInput({ target: { value: '' } })
  await nextTick()
  date.onInput({ target: { value: '2027-01-01' } })
  assert.deepEqual(calls.slice(2), ['2026-12-18 02:00', '', '2027-01-01 02:00'])

  const end = reactive({ modelValue: '', label: '结束时间', startDate: first })
  const changes = []
  const renderEnd = component.setup(end, { emit(event, value) {
    assert.equal(event, 'update:modelValue')
    changes.push(value)
    end.modelValue = value
  } })
  const endCache = []
  const endTree = () => renderEnd({}, endCache).children
  const [main, toggle] = endTree()[0].children
  assert.doesNotMatch(main.props['aria-label'], /手机当前时间/)
  main.props.onClick()
  const inputs = () => endTree()[1].children.map(label => label.children.find(n => n.type === 'input').props)
  assert.deepEqual(inputs().map(i => i.value), ['2026-12-17', ''])
  toggle.props.onClick()
  toggle.props.onClick()
  assert.deepEqual(changes, [])
  inputs()[0].onInput({ target: { value: '2026-12-18' } })
  inputs()[1].onInput({ target: { value: '00:02' } })
  await nextTick()
  main.props.onClick()
  main.props.onClick()
  assert.deepEqual(inputs().map(i => i.value), ['2026-12-18', '00:02'])
  assert.deepEqual(changes, ['', next])
})
