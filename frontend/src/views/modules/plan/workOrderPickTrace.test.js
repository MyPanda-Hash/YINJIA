import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { setImmediate } from 'node:timers/promises'
import { createSSRApp, effectScope, h, inject, nextTick, provide, reactive } from 'vue'
import { compileScript, parse } from 'vue/compiler-sfc'
import { renderToString } from 'vue/server-renderer'
import en from '../../../i18n/locales/en.js'
import ja from '../../../i18n/locales/ja.js'

function source(name) {
  return readFileSync(new URL('./' + name + '.vue', import.meta.url), 'utf8')
}

async function component(name, inlineTemplate) {
  const { descriptor, errors } = parse(source(name))
  assert.deepEqual(errors, [])
  const script = compileScript(descriptor, { id: name, inlineTemplate }).content
    .replaceAll(/from ['"]vue['"]/g, 'from ' + JSON.stringify(import.meta.resolve('vue')))
    .replace("import { tt } from '@/i18n'", 'const tt = s => s')
    .replace("import request from '@core/request'", 'export const request = {}')
    .replace("import WorkOrderPickTrace from './WorkOrderPickTrace.vue'", 'const WorkOrderPickTrace = {}')
    .replace("'@core/panel-engine'", JSON.stringify(import.meta.resolve('../../../core/panel-engine.js')))
    .replace("'@/business/mobilePick'", JSON.stringify(import.meta.resolve('../../../business/mobilePick.js')))
  return import('data:text/javascript,' + encodeURIComponent(script))
}

// 仅用轻量表格外壳展开全部列，数量、物料、单号和状态均由真实 Vue 模板渲染。
async function render(rows) {
  const { default: view } = await component('WorkOrderPickTrace', true)
  const app = createSSRApp(view, { rows })
  app.component('el-table', {
    props: ['data'],
    setup(props, { slots }) {
      provide('rows', props.data)
      return () => h('section', slots.default())
    },
  })
  app.component('el-table-column', {
    props: ['label', 'prop'],
    setup(props, { slots }) {
      const data = inject('rows')
      return () => h('div', [props.label, ...data.map(row => slots.default?.({ row }) ?? row[props.prop])])
    },
  })
  return (await renderToString(app)).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
}

test('按物料显示服务端分批累计结果，区分发料和退料的待审核数，保留实物编码和批号', async () => {
  const html = await render([{
    工单行号: 3, 领料类型: '组装', 物料编码: 'A1', 物料名称: '盖', 计量单位: 'kg',
    申请数量: 50, 实发数量: 50, 待审发料数量: 20, 已退数量: 5, 待审退料数量: 0.0123, 待发数量: 5, 已结未发数量: 25,
    过程明细: [
      { 类型: '申请', 批次号: 2, 数量: 5, 单据编号: 'LL-02', 状态: '未完成' },
      { 类型: '发料', 轮次: 3, 数量: 20, 单据编号: 'LL-03', 状态: '待审核', 物料编码: 'B2', 物料名称: '新盖', 批号: 'LOT-8' },
      { 类型: '退料', 数量: 5, 单据编号: 'RT-01', 来源领料单号: 'LL-01', 状态: '已审核' },
      { 类型: '申请', 申请ID: 34, 单据编号: '', 数量: 25, 状态: '已结单' },
    ],
  }])
  for (const text of ['申请数量 50', '实发数量 50', '含待审 20', '已退数量 5', '另有 0.0123 待审',
    '待发数量 5', '第2批', '第3轮', 'LL-02', 'LL-03', 'RT-01', 'B2', '替代物料 新盖', 'LOT-8', '20 kg',
    '申请记录 #34', '来源领料单号 LL-01', '已结单', '已结未发 25']) {
    assert.ok(html.includes(text), text + ' ' + html)
  }
  assert.match(await render([]), /暂无领料申请或收发记录/)
  const manual = await render([{ 物料编码: 'M2', 实发数量: 8, 过程明细: [] }])
  assert.match(manual, /领料类型 未分类/)
  assert.match(manual, /申请数量 — 实发数量 8/)
})

test('工单追溯按行重载，慢响应不能覆盖新行，失败可重试且不会显示空台账', async () => {
  const { default: dialog, request } = await component('WorkOrderTraceDialog', false)
  const calls = []
  request.post = (path, body) => path.endsWith('/trace')
    ? new Promise(resolve => calls.push({ body, resolve })) : Promise.resolve({ data: null })
  const props = reactive({ modelValue: true, code: 'GD-01', 行id: 8 })
  const scope = effectScope()
  try {
    const state = scope.run(() => dialog.setup(props, { expose() {}, emit() {} }))
    props.行id = 9
    await nextTick()
    assert.deepEqual(calls.map(c => c.body.工单行id), [8, 9])
    calls[1].resolve({ code: 200, data: { 头: {}, 领料进度: [{ 物料编码: 'NEW' }] } })
    await setImmediate()
    calls[0].resolve({ code: 200, data: { 头: {}, 领料进度: [] } })
    await setImmediate()
    assert.equal(state.trace.value.领料进度[0].物料编码, 'NEW')
    props.行id = 10
    await nextTick()
    calls[2].resolve({ code: 409, message: '工单行不存在' })
    await setImmediate()
    assert.equal(state.trace.value, null)
    assert.ok(state.failed.value)
    const retry = state.load()
    calls[3].resolve({ code: 200, data: { 头: {}, 领料进度: [] } })
    await retry
    assert.equal(state.failed.value, false)
    assert.deepEqual(state.trace.value.领料进度, [])
  } finally {
    scope.stop()
  }
})

test('进度与原出库明细并列，英文和日文保留插值', () => {
  const list = source('WorkOrderList')
  assert.match(list, /@click="openTrace\(currentRow\)"/)
  assert.match(list, /@click="openTrace\(row\)"/)
  const dialog = source('WorkOrderTraceDialog')
  assert.match(dialog, /<WorkOrderPickTrace :rows="trace\['领料进度'\]"/)
  assert.match(dialog, /<el-table :data="trace\['领料数据'\]"/)
  const keys = [...source('WorkOrderPickTrace').matchAll(/tt\('([^']+)'/g)].map(match => match[1])
  for (const { biz } of [en, ja]) {
    for (const key of [...keys, '领料进度', '领料数据', '工单追溯加载失败', '申请', '发料', '退料',
      '待审核', '已审核', '未完成', '已完成', '已结单', '组装', '混料', '未分类']) {
      assert.ok(biz[key], key)
      if (key.includes('{n}')) assert.ok(biz[key].includes('{n}'), key)
    }
  }
})
