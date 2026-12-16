// 本机回归。预热元数据后让空提交停在客户校验，不填客户也不指定单号。
import assert from 'node:assert/strict'
import { login } from '../_qc-insp-verify-20261106/_lib.mjs'

const base = 'http://127.0.0.1:8090'
const before = process.argv[2] === 'before'
for (const factory of before ? ['YJ_TEST'] : ['YJ_TEST', 'YJ']) {
  const { token, user } = await login(base, { factory })
  assert.equal(user.factory, factory)
  const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }
  const api = base + '/api/px/'
  const config = await fetch(api + 'getPanelConfig?panelCode=RD_APPROVAL', { headers })
  const panel = await config.json()
  assert.equal(panel.code, 200)
  assert.ok(panel.data.metadata)
  const response = await fetch(api + 'callButton', {
    method: 'POST', headers,
    body: JSON.stringify({ panelCode: 'RD_APPROVAL', buttonName: '保存', formData: {} })
  })
  const { code, message } = await response.json()
  console.log(factory, 'RD_APPROVAL HTTP', response.status, 'code', code,
    '51001', message.includes('51001'), 'customer validation', message === '请先选择有客户编码的客户')
  if (before) {
    assert.equal(response.status, 500)
    assert.ok(message.includes('51001') && message.includes('立项编号分配繁忙'))
  } else {
    assert.equal(response.status, 400)
    assert.equal(code, 400)
    assert.equal(message, '请先选择有客户编码的客户')
  }
}
