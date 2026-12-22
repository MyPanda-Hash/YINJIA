import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileScript, parse } from 'vue/compiler-sfc'
import { reactive, nextTick } from 'vue'
import { addMaterial, changeRequest, createRequest, requestDraft, requestMaterialCode, validQuantity } from './otherPickRequest.js'

const material = { 物料编码: 'P-01', 物料名称: '包装袋', 规格型号: '大', 计量单位: '个' }
const line = { id: 7, ...material, 申请数量: 12, 已发数量: 5, 撤回数量: 0, 待发数量: 7 }
const doc = { id: 2, 申请单号: 'OP-2', 版本: 'v1', 明细: [line] }

test('物料码与商品编码可混扫，不将批号、箱量或工单领料标记带进申请', () => {
  for (const raw of ['P-01', '0@P-01', '0@P-01@20261222@8', 'P-01|B|3'])
    assert.equal(requestMaterialCode(raw), 'P-01')
  for (const raw of [' ', '0@@123', '0@GD-1@1001@A', '0@GD-1@1001@M@LL-0001', '7@P-01'])
    assert.equal(requestMaterialCode(raw), '')
  const rows = []
  assert.equal(addMaterial(rows, 'P-02', material), 'missing')
  assert.equal(addMaterial(rows, 'p-01', material), 'added')
  assert.equal(requestDraft(rows), null)
  rows[0].数量 = '0.125'
  assert.equal(addMaterial(rows, 'P-01', material), 'duplicate')
  assert.deepEqual(requestDraft(rows, '6'), { 部门id: 6, 明细: [{ 物料编码: 'P-01', 数量: 0.125 }] })
  assert.equal(requestDraft(rows).部门id, null)
})

test('每行须为大于零的四位以内小数，任意一行有误时整单不提交', () => {
  for (const value of [1, '.25', '1.2', 0.0001, '10000.0130']) assert.ok(validQuantity(value))
  for (const 数量 of [0, -1, '', null, '1e4', '0.12345', 'NaN', '1 2', Infinity]) {
    assert.equal(validQuantity(数量), false)
    assert.equal(requestDraft([{ 物料编码: 'P-01', 数量: 1 }, { 物料编码: 'P-02', 数量 }]), null)
  }
})

test('同样的内容重试复用标识，改数量、改部门或确认成功后再下单均重新计号', () => {
  let id = 0
  const make = (数量, dept, prev) => createRequest(requestDraft([{ ...material, 数量 }], dept), prev, () => String(++id))
  const first = make(1, 5)
  assert.equal(make('1.00', '5', first).body.请求标识, first.body.请求标识)
  for (const other of [make(2, 5, first), make(1, 6, first), make(1, 5)])
    assert.notEqual(other.body.请求标识, first.body.请求标识)
})

test('追加只传本次增加量，撤回只传申请和行的身份、原始版本，不冲回已发', () => {
  const target = { doc, line, action: 'add' }
  const body = { id: 2, 明细id: 7, 版本: 'v1' }
  assert.deepEqual(changeRequest(target, '2.25'), { ...body, 数量: 2.25 })
  assert.equal(changeRequest(target, 0), null)
  assert.equal(changeRequest({ ...target, doc: { ...doc, 版本: '' } }, 3), null)
  const withdraw = { ...target, action: 'withdraw' }
  assert.deepEqual(changeRequest(withdraw, 99), body)
  assert.equal(changeRequest({ ...withdraw, line: { ...line, 待发数量: 0 } }), null)
})

function component(name) {
  const { descriptor, errors } = parse(readFileSync(new URL(name + '.vue', import.meta.url), 'utf8'))
  assert.deepEqual(errors, [])
  compileScript(descriptor, { id: name, inlineTemplate: true })
  return descriptor
}

// 挂真实申请组件的 setup，仅替换 HTTP 和翻译函数，验证慢扫码、修改及撤回期间的状态。
async function setup() {
  const src = compileScript(component('OtherPickRequest'), { id: 'request' }).content
    .replace("'vue'", JSON.stringify(import.meta.resolve('vue')))
    .replace("import request from '@core/request'", 'export const request = {}')
    .replace("import { tt } from '@/i18n'", 'const tt = text => text')
    .replace("import { useUserStore } from '@/stores/user'", "const useUserStore = () => ({token:'demo'}), localStorage = {getItem: () => 'demo'}")
    .replace("'@core/panel-engine'", JSON.stringify(import.meta.resolve('../../core/panel-engine.js')))
    .replace("'@/business/mobilePick'", JSON.stringify(import.meta.resolve('../../business/mobilePick.js')))
    .replace("'./otherPickRequest'", JSON.stringify(import.meta.resolve('./otherPickRequest.js')))
  const { default: page, request } = await import('data:text/javascript,' + encodeURIComponent(src))
  const props = reactive({ active: false, editable: true })
  const state = page.setup(props, { expose() {}, emit() {} })
  return { state, request, props }
}

test('工单与物料两种相机回调分流，PDA 连扫按顺序加入，切回工单和只读用户不接收物料', async () => {
  const code = component('MobilePickCreate').scriptSetup.content
  assert.match(code, /if \(otherMode.value\) otherPage.value\?\.addCodes\(\[code\]\)/)
  assert.match(code, /if \(otherMode.value\) return otherPage.value\?\.addCodes\(codes\)/)
  const { state, request, props } = await setup()
  let resolveFirst
  request.get = async (url, options) => {
    if (url.endsWith('/depts')) return { code: 200, data: [{ id: 3, 名称: '车间' }] }
    if (url.endsWith('/myDept')) return { code: 200, data: { id: 3 } }
    if (url.endsWith('/mine')) return { code: 200, data: { 列表: [doc], 总数: 1 } }
    assert.equal(url, '/px/otherPick/material')
    const 物料编码 = options.params.code
    if (物料编码 === 'P-01') await new Promise(resolve => { resolveFirst = resolve })
    return { code: 200, data: { ...material, 物料编码 } }
  }
  props.active = true
  await nextTick()
  const first = state.addCodes(['0@P-01'])
  await state.addCodes(['P-02'])
  assert.ok(state.adding.value)
  assert.equal(state.lines.value.length, 0)
  resolveFirst()
  await first
  assert.equal(state.deptId.value, 3)
  assert.deepEqual(state.lines.value.map(row => row.物料编码), ['P-01', 'P-02'])
  props.active = false
  await state.addCodes(['P-03'])
  props.editable = false
  props.active = true
  await state.addCodes(['P-04'])
  assert.equal(state.lines.value.length, 2)
})

test('提交时防重复，撤回遇到仓库发料冲突时刷新原申请，旧确认框不能再提交', async () => {
  const { state, request, props } = await setup()
  const calls = []
  let latest = doc
  request.get = async () => ({ code: 200, data: { 列表: [latest], 总数: 1 } })
  request.post = async (url, body) => {
    calls.push({ url, body })
    if (url.endsWith('/create')) return { code: 200, data: latest }
    if (url.endsWith('/add')) {
      latest = { ...doc, 版本: 'v2', 明细: [{ ...line, 申请数量: 15, 待发数量: 10 }] }
      return { code: 200, data: latest }
    }
    latest = { ...doc, 版本: 'v3', 明细: [{ ...line, 申请数量: 15, 已发数量: 10, 待发数量: 5 }] }
    return { code: 409, message: '发料进度已变化' }
  }
  props.active = true
  await nextTick()
  await nextTick()
  state.lines.value = [{ ...material, 数量: 12 }]
  state.user.token = 'another'
  await state.submit()
  assert.equal(calls.length, 0)
  assert.ok(state.submitError.value)
  state.user.token = 'demo'
  await Promise.all([state.submit(), state.submit()])
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, '/px/otherPick/create')
  assert.ok(calls[0].body.请求标识.length <= 64)
  assert.equal(state.lines.value.length, 0)
  state.edit(doc, line, 'add')
  state.amount.value = '3'
  await state.confirm()
  assert.equal(state.docs.value[0].明细[0].待发数量, 10)
  state.edit(latest, latest.明细[0], 'withdraw')
  await state.confirm()
  assert.equal(calls[2].body.版本, 'v2')
  assert.equal(state.changeError.value, '发料进度已变化')
  assert.equal(state.docs.value[0].明细[0].待发数量, 5)
  await state.confirm()
  assert.equal(calls.length, 3)
})
