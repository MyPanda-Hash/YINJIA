import test from 'node:test'
import assert from 'node:assert/strict'
import { forgetWithdrawnReport, reportRetry } from './workReportRetry.js'

test('服务器已收单但响应丢失，撤回只释放该回执对应的重试号', () => {
  const store = {
    'mes:report:1': 'ab', 'mes:report:2': 'cd', other: 'ab',
    getItem(key) { return this[key] }, removeItem(key) { delete this[key] },
  }
  forgetWithdrawnReport('AB', store)
  assert.equal(store['mes:report:1'], undefined)
  assert.equal(store['mes:report:2'], 'cd')
  assert.equal(store.other, 'ab')
})
test('报工重试跨刷新、按账号账套与工单行隔离，已确认后同量可再次报', () => {
  const data = new Map()
  const store = {getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}
  const user = {account:'a',factory:{code:'YJ_TEST'}}
  const body = {woNo:'WO',工单行号:1,工序:'成型',数量:2}
  let next = 0
  const start = (u={}, p={})=>reportRetry({...user,...u},{...body,...p},store,()=>String(++next))
  const first = start()
  assert.equal(start().requestId,first.requestId)
  const bound = start({}, {frameQr:'A|20261224-01'})
  assert.notEqual(bound.requestId, first.requestId)
  assert.notEqual(bound.requestId, start({}, {frameQr:'A|20261224-02'}).requestId)
  assert.equal(bound.requestId, start({}, {frameQr:'A|20261224-01'}).requestId)
  for (const scope of [{account:'b'},{factory:{code:'YJ'}}]) assert.notEqual(start(scope).requestId,first.requestId)
  for (const item of [{工单行号:2},{工序:'检验'},{数量:3}]) assert.notEqual(start({},item).requestId,first.requestId)
  start().done()
  const second = start()
  assert.notEqual(second.requestId,first.requestId)
  first.done()
  assert.equal(start().requestId,second.requestId)
})
