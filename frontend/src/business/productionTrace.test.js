import test from 'node:test'
import assert from 'node:assert/strict'
import { traceLookup, traceSections, matchesRecord } from './productionTrace.js'
import en from '../i18n/locales/en.js'
import ja from '../i18n/locales/ja.js'

test('工单码定位行，手工输入工单不默认首行', () => {
  const key = 'GD-2026-10-0228'
  assert.deepEqual(traceLookup('  0@' + key + '@1007 '), { key, line:7 })
  assert.deepEqual(traceLookup(key + '#7'), { key, line:7 })
  assert.deepEqual(traceLookup(key), { key })
})

test('原料同批不同物料不能混入，称重、框标、箱码保留原串', () => {
  const query = traceLookup('0@T361@20261014')
  assert.equal(matchesRecord({ 材料编码:'T361', 批号:'20261014' },query),true)
  assert.equal(matchesRecord({ 物料编号:'T362', 物料批次:'20261014' },query),false)
  for (const key of ['A-54-08|20261208|12.77','A-54-08|20261208-01','FG1:EXAMPLE:4']) {
    assert.equal(traceLookup(key).key,key)
    assert.ok(matchesRecord({ 二维码内容:key },traceLookup(key)))
  }
  assert.ok(matchesRecord({箱码:'FG1:EXAMPLE:4'},traceLookup('FG1:EXAMPLE:4')))
  const carton = 'FG2:' + 'A'.repeat(32)
  assert.deepEqual(traceLookup('GD-01#1@T201@20261214@15@' + carton), { key: carton })
  assert.ok(matchesRecord({混料主单号:'HL5'},traceLookup('hl5')))
})

test('各段及列名的英日词条完整', () => {
  for (const loc of [en,ja]) for (const s of traceSections) {
    for (const key of [s.title,...s.fields]) assert.ok(loc.biz[key],key)
  }
})
