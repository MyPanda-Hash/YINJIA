import test from 'node:test'
import assert from 'node:assert/strict'
import { affectsPortal, installPortalRefresh, notifyPortalRefresh, subscribePortalRefresh } from './portalRefresh.js'

test('审批、撤回、驳回和保存自动送审仅在业务成功后通知', () => {
  for (const action of ['提交审批', '审批通过', '审批驳回', '撤回审批', '会签通过', '修改审批驳回']) {
    assert.equal(affectsPortal(action, { code: 200 }), true)
    for (const response of [undefined, { code: 403 }, { code: 500 }, {}]) {
      assert.equal(affectsPortal(action, response), false)
    }
  }
  assert.equal(affectsPortal('提交', { code: 200, data: { 单据状态: '审批中' } }), true)
  assert.equal(affectsPortal('提交', { code: 200, data: { 单据状态: '草稿' } }), false)
  assert.equal(affectsPortal('查询', { code: 200 }), false)
})

test('通知只在当前会话生效，失败的订阅者不能破坏写入结果或触发循环广播', () => {
  let onStorage, sent
  const seen = []
  globalThis.window = {
    addEventListener(type, callback) { onStorage = callback },
    removeEventListener(type, callback) { if (callback === onStorage) onStorage = null },
  }
  globalThis.localStorage = {
    setItem(key, newValue) { sent = { key, newValue } },
    removeItem() {},
  }
  let scope = 'A'
  const stop = installPortalRefresh(() => scope)
  const bad = subscribePortalRefresh(() => { throw Error('detached') })
  const good = subscribePortalRefresh(reason => seen.push(reason))
  try {
    notifyPortalRefresh()
    assert.deepEqual(seen, ['approval'])
    assert.deepEqual(Object.keys(JSON.parse(sent.newValue)).sort(), ['id', 'reason', 'scope'])
    const event = sent
    onStorage(event)
    assert.equal(event, sent)
    scope = 'B'
    onStorage(event)
    onStorage({ key: event.key, newValue: 'bad' })
    notifyPortalRefresh('message')
    good()
    notifyPortalRefresh()
    assert.deepEqual(seen, ['approval', 'approval', 'message'])
  } finally {
    bad(); good(); stop()
    delete globalThis.window
    delete globalThis.localStorage
  }
})
