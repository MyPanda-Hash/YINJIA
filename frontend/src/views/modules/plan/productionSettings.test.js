import test from 'node:test'
import assert from 'node:assert/strict'
import { parsePercent, readPercent, exampleLimit } from './productionSettings.js'

test('允许零超产、两位小数和上界，不自动夹回无效输入', () => {
  for (const value of ['0', '0.01', '3.00', ' 12.34 ', '100.00']) assert.equal(parsePercent(value), Number(value))
  for (const value of ['', ' ', '-1', '1.001', '100.01', '1e1', '3%', '3.', null]) assert.equal(parsePercent(value), null)
})

test('读取失败、响应异常时不使用默认值，保留有效零值', () => {
  const result = (value, code = 200) => ({ code, data: { 允许超产比例: value } })
  for (const response of [null, {}, result(3, 403), result(null), result('3'), result(101), result(1.001)]) {
    assert.equal(readPercent(response), null)
  }
  for (const value of [0, 3, 5.25, 100]) assert.equal(readPercent(result(value)), value)
})

test('首道工序 1000 支示例保留小数并避免浮点误差', () => {
  for (const [rate, qty] of [[0, 1000], [0.25, 1002.5], [3, 1030], [3.19, 1031.9], [13.7, 1137], [100, 2000]]) {
    assert.equal(exampleLimit(rate), qty)
  }
})
