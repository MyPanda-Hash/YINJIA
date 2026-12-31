import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { reactive, ref } from 'vue'
import { installAppContext } from '../panel-runtime.js'
import { labelSize } from '../panel/labelPaper.js'
import { useLabelPaper } from './useLabelPaper.js'

function mockStorage(t, store) {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: store })
  t.after(() => {
    if (old) Object.defineProperty(globalThis, 'localStorage', old)
    else delete globalThis.localStorage
  })
}

function setup(t, account, values = new Map()) {
  mockStorage(t, { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, v) })
  const user = reactive({ account, userInfo: { factory: 'site-a' } })
  installAppContext({ user })
  return user
}

test('全新账号仍按 75×100，改选一个入口不影响同屏其他入口，刷新按原选择恢复', async t => {
  const values = new Map([['yj.print.paper.a', 'ROLL241']])
  const user = setup(t, 'a', values)
  const scopes = [
    'material:PU_ORDER', 'material:SUPPLIER_PU_ORDER', 'material:delivery-history',
    'card:INV', 'card:WHLOC', 'card:PURCHASE_IN', 'MOBILE_FRAME_LABEL', 'MOBILE_SEMI_PRINT', 'MOBILE_MIX_SCAN',
    'qr:QC_RECV:lot', 'qr:BARCODE_MAT:barcode', 'qr:BARCODE_WIP:barcode', 'qr:BARCODE_FIN:barcode',
    'qr:MANU_ORDER:work-order', 'qr:MANU_ORDER:product', 'FINISH_IN', 'MOBILE_FINISH_LABEL',
  ]
  const extra = k => k.startsWith('qr:') ? 'A4' : k.includes('FINISH') ? '70x50' : undefined
  const open = hook => scopes.map(k => hook(k, extra(k)))
  const all = open(useLabelPaper)
  const read = (list = all) => list.map(p => p.value)
  const defaults = scopes.map(() => '75x100')
  assert.deepEqual(read(), defaults)
  assert.deepEqual(labelSize(), { w: 75, h: 100 })
  assert.deepEqual(labelSize('invalid'), labelSize())
  const expected = [...defaults]
  scopes.forEach((k, i) => {
    expected[i] = extra(k) || '100x75'
    all[i].value = expected[i]
    assert.deepEqual(read(), expected, k)
  })
  const refreshed = await import('./useLabelPaper.js?reload')
  assert.deepEqual(read(open(refreshed.useLabelPaper)), expected)
  user.account = 'b'
  assert.deepEqual(read(), defaults)
  user.account = 'a'
  user.userInfo.factory = 'site-b'
  assert.deepEqual(read(), defaults)
  user.userInfo.factory = 'site-a'
  assert.deepEqual(read(), expected)
  assert.equal(values.get('yj.print.paper.a'), 'ROLL241')
  assert.equal(values.has('yj.print.labelPaper.a'), false)
})

test('旧账号沿用最近兼容纸型，旧记录保持原样，新选择只记在当前入口', async t => {
  const old = 'yj.print.labelPaper.legacy'
  const history = '["wrong","70x50","A4","100x75","75x100"]'
  const values = new Map([[old, history]])
  setup(t, 'legacy', values)
  const first = useLabelPaper('material:PU_ORDER')
  const reprint = useLabelPaper('material:PU_ORDER')
  const barcode = useLabelPaper('qr:BARCODE_MAT:barcode', 'A4')
  const finished = useLabelPaper('FINISH_IN', '70x50')
  assert.deepEqual([first.value, barcode.value, finished.value], ['100x75', 'A4', '70x50'])
  first.value = '75x100'
  first.value = 'A4'
  first.value = '70x50'
  assert.deepEqual([reprint.value, barcode.value, finished.value], ['75x100', 'A4', '70x50'])
  assert.equal(useLabelPaper('material:delivery-history').value, '100x75')
  assert.equal(values.get(old), history)
  assert.equal(values.size, 2)
  const refreshed = await import('./useLabelPaper.js?legacy')
  assert.equal(refreshed.useLabelPaper('material:PU_ORDER').value, '75x100')
})

test('复用的弹窗跟随来源切换，切回时恢复自己的选择', t => {
  setup(t, 'dialog')
  const source = ref('PU_ORDER')
  const paper = useLabelPaper(() => 'material:' + source.value)
  paper.value = '100x75'
  source.value = 'SUPPLIER_PU_ORDER'
  assert.equal(paper.value, '75x100')
  source.value = 'PU_ORDER'
  assert.equal(paper.value, '100x75')
  assert.throws(() => useLabelPaper().value, /scope required/)
})

test('损坏记录和不可用的本机存储不影响选择，禁用存储仍按入口隔离', t => {
  const user = reactive({ account: 'damaged' })
  installAppContext({ user })
  mockStorage(t, {
    getItem(key) {
      if (user.account === 'blocked') throw new Error('blocked')
      if (key.startsWith('yj.print.labelPaperByScope.')) return user.account === 'wrong' ? 'A4' : null
      return '{'
    },
    setItem() { throw new Error('read only') },
  })
  const paper = useLabelPaper('card:INV')
  for (const account of ['damaged', 'blocked', 'wrong']) {
    user.account = account
    assert.equal(paper.value, '75x100')
    paper.value = '100x75'
    assert.equal(useLabelPaper('card:INV').value, '100x75')
    assert.equal(useLabelPaper('card:WHLOC').value, '75x100')
  }
})

test('档案、采购入库、二维码和各手机打印入口均带独立标识，不能退回共用记忆', () => {
  const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
  const list = read('../views/PanelxList.vue')
  assert.equal(list.split('await chooseLabelPaper(panelCode.value)').length, 3)
  assert.ok(read('../views/chooseLabelPaper.js').includes("useLabelPaper('card:' + panelCode)"))
  assert.ok(list.includes('qr:${panelCode}:${qrKind}'))
  for (const kind of ['lot', 'barcode', 'work-order', 'product']) assert.ok(list.includes("showQrLabels('" + kind + "')"))
  assert.ok(read('../views/QrLabelDialog.vue').includes("useLabelPaper(() => props.paperScope, 'A4')"))
  for (const [file, scope] of [['FrameLabel', 'MOBILE_FRAME_LABEL'], ['MixScan', 'MOBILE_MIX_SCAN'], ['SemiPrintDoc', 'MOBILE_SEMI_PRINT']]) {
    assert.ok(read('../../views/mobile/Mobile' + file + '.vue').includes("useLabelPaper('" + scope + "')"))
  }
  assert.ok(read('../../views/mobile/MobileFinishLabel.vue').includes("useLabelPaper(() => props.receipt ? 'FINISH_IN' : 'MOBILE_FINISH_LABEL', '70x50')"))
})
