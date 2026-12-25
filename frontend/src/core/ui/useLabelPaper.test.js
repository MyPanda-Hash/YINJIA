import test from 'node:test'
import assert from 'node:assert/strict'
import { reactive } from 'vue'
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

test('默认按 75×100 出纸，切换后同账号跨入口同步，刷新恢复最近支持的纸型', async t => {
  const values = new Map([['yj.print.paper.a', 'ROLL241']])
  mockStorage(t, { getItem: k => values.get(k), setItem: (k, v) => values.set(k, v) })
  const user = reactive({ account: 'a' })
  installAppContext({ user })
  const supplier = useLabelPaper()
  const barcode = useLabelPaper('A4')
  const finished = useLabelPaper('70x50')
  const selection = () => [supplier.value, barcode.value, finished.value]
  assert.deepEqual(selection(), ['75x100', '75x100', '75x100'])
  assert.deepEqual(labelSize(), { w: 75, h: 100 })
  assert.deepEqual(labelSize('invalid'), labelSize())
  supplier.value = '100x75'
  assert.deepEqual(selection(), ['100x75', '100x75', '100x75'])
  barcode.value = 'A4'
  finished.value = '70x50'
  supplier.value = 'A4'
  assert.deepEqual(selection(), ['100x75', 'A4', '70x50'])
  const refreshed = await import('./useLabelPaper.js?reload')
  assert.equal(refreshed.useLabelPaper().value, '100x75')
  assert.equal(refreshed.useLabelPaper('A4').value, 'A4')
  assert.equal(refreshed.useLabelPaper('70x50').value, '70x50')
  user.account = 'b'
  assert.deepEqual(selection(), ['75x100', '75x100', '75x100'])
  user.account = 'a'
  assert.deepEqual(selection(), ['100x75', 'A4', '70x50'])
  finished.value = '75x100'
  assert.deepEqual(selection(), ['75x100', '75x100', '75x100'])
  assert.equal(values.get('yj.print.paper.a'), 'ROLL241')
})

test('损坏记录和不可用的本机存储不影响选择标签纸', t => {
  const user = reactive({ account: 'damaged' })
  installAppContext({ user })
  mockStorage(t, {
    getItem() {
      if (user.account === 'blocked') throw new Error('blocked')
      return user.account === 'damaged' ? '{' : '["wrong","A4"]'
    },
    setItem() { throw new Error('read only') },
  })
  const paper = useLabelPaper()
  for (const account of ['damaged', 'blocked', 'wrong']) {
    user.account = account
    assert.equal(paper.value, '75x100')
    paper.value = '100x75'
    assert.equal(useLabelPaper().value, '100x75')
  }
})
