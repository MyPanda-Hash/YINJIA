import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, compileScript } from 'vue/compiler-sfc'
import {
  toMixRows, mixProgress, applyConfirm, buildScanPayload, buildSaveDocPayload,
  checkScaleReading, scaleReadingOf, scaleQty,
} from './mixScan.js'
import { changedLoad, draftLimit, mixDraftKey, reweighState } from './mixWeighing.js'
import { fmtWeight } from './mobileWeight.js'
import en from '../i18n/locales/en.js'
import ja from '../i18n/locales/ja.js'

test('单锅同料 10 + 10 + 14.8428，重复响应不重计，首秤不算投足', () => {
  const rows = toMixRows([{ 物料编号: 'YJ-TJHZ-001', 本批应投: 34.8428, 应投: 1525.3432, 单位: 'kg' }])
  const row = rows[0]
  const add = (qty, total) => applyConfirm(rows, { code: row.编码, batch: 'A', qty, total })
  assert.equal(mixProgress(rows, true).ok, false)
  add(10, 10)
  add(10, 10)
  assert.equal(row.待投, 24.8428)
  assert.equal(row.已确认, false)
  assert.equal(mixProgress(rows).done, 0)
  assert.equal(buildSaveDocPayload({}).已确认偏差, undefined)
  assert.equal(buildSaveDocPayload({ confirmDifference: true }).已确认偏差, undefined)
  assert.equal(applyConfirm(rows, { code: row.编码, batch: 'B', qty: 10 }).reason, 'batch')
  add(10, 20)
  assert.equal(row.待投, 14.8428)
  add(14.8428, 34.8428)
  assert.equal(row.待投, 0)
  assert.equal(row.已确认, true)
  assert.deepEqual(mixProgress(rows), { total: 1, done: 1, ok: true, missing: [] })
})

test('单锅按原单位累计，目标与理论计划分开，闭区间外不可跳过校验', () => {
  const data = { 物料编号: 'HP-08', 单位: 'g', 配方比例: '12.05%', 本批应投: 9999.8,
    称量目标: 10000, 允许下限: 9700, 允许上限: 10300, 允许误差百分比: 3 }
  for (const [total, ok] of [[0,false],[9699.9999,false],[9700,true],[10000,true],[10300,true],[10300.0001,false]]) {
    const rows = toMixRows([{...data, 实投: total}])
    assert.equal(rows[0].已确认, ok)
    assert.equal(mixProgress(rows).ok, ok)
    assert.equal(mixProgress(rows, true).ok, ok)
  }
  const rows = toMixRows([data])
  const row = rows[0]
  assert.equal(row.工艺比例, '12.05%')
  assert.equal(row.本批应投, 9999.8)
  assert.equal(row.称量目标, 10000)
  for (const [qty, ok] of [[5000,false], [4700,true], [600,true], [1,false]]) {
    applyConfirm(rows, { code: 'HP-08', qty })
    assert.equal(row.已确认, ok)
    assert.equal(mixProgress(rows).ok, ok)
  }
  assert.equal(row.待投, -301)
})

test('HP-08 按 kg 核对，写入原单位 g 的增量、计划与前次实投', () => {
  const [line] = toMixRows([{ 物料编号: 'HP-08', 单位: 'g', 本批应投: 12049.1444, 应投: 527343.211, 实投: 10000 }])
  assert.equal(fmtWeight(line.应投, line.单位), '527.343211')
  assert.equal(fmtWeight(line.本批应投, line.单位), '12.0491444')
  assert.equal(fmtWeight(line.待投, line.单位), '2.0491444')
  const body = buildScanPayload({ line, qty: scaleQty(2.0491444, line.单位) })
  assert.equal(body.单位, 'g')
  assert.equal(body.实际用量, 2049.1444)
  assert.equal(body.前次实投, 10000)
  assert.equal(body.计划用量, 12049.1444)
})

test('卸秤后可再称同重的下一份，旧样本、报警和未变化的读数不重复记录', () => {
  const previous = { value: 10, at: new Date(10_000) }
  const next = { value: 10, at: new Date(11_000) }
  assert.equal(changedLoad(previous, next), false)
  assert.equal(changedLoad(previous, { ...next, value: 0 }), true)
  assert.equal(changedLoad(previous, { ...next, value: 14.8428 }), true)
  assert.equal(changedLoad(previous, { ...previous, value: 14.8428 }), false)
  assert.equal(changedLoad(previous, null), false)
  assert.equal(scaleReadingOf({ points: [{ name: '温度', valueNum: 32, unit: '℃' }] }), null)
  for (const status of ['alarm', 'stale']) {
    const reading = scaleReadingOf({ points: [{ name: '重量', valueNum: 9, unit: 'kg', at: next.at, status }] })
    assert.equal(changedLoad(previous, reading), false)
    assert.equal(checkScaleReading(reading, reading, { now: 11_001 }).ok, false)
  }
})

test('刷新同账套同工单行同锅才能取回已投料草稿的锅重，撤空后清掉', () => {
  const cache = new Map()
  const session = { getItem: k => cache.get(k), setItem: (k, v) => cache.set(k, v), removeItem: k => cache.delete(k) }
  const order = { 工单号: 'GD-1', 工单行号: 1, 已混批次: 2 }
  const key = mixDraftKey('YJ_TEST', order)
  const lines = [{ 实投: 10 }]
  assert.equal(draftLimit(session, key, lines, '100'), '100')
  assert.equal(draftLimit(session, key, lines), '100')
  assert.equal(draftLimit(session, mixDraftKey('YJ', order), lines), '')
  assert.equal(draftLimit(session, mixDraftKey('YJ_TEST', { ...order, 已混批次: 3 }), lines), '')
  assert.equal(draftLimit(session, mixDraftKey('YJ_TEST', { ...order, 工单行号: 2 }), lines), '')
  assert.equal(draftLimit(session, key, [{ 实投: 0 }]), '')
  assert.equal(cache.size, 0)
})

test('复称以服务端流水为准，刷新、撤回后重新核对合计，已出件或合计不一致不可再提交', () => {
  const doc = { 投料合计: 35, 复称明细: [], 复称合计: 0, 明细: [] }
  assert.equal(reweighState(doc).ready, false)
  doc.复称明细 = [{ 行id: 9, 重量: 10 }, { 行id: 10, 重量: 10 }, { 行id: 11, 重量: 14.8428 }]
  assert.equal(reweighState(doc).ready, false)
  doc.复称合计 = 34.8428
  const reloaded = reweighState(JSON.parse(JSON.stringify(doc)))
  assert.equal(reloaded.ready, true)
  assert.equal(reloaded.total, 34.8428)
  assert.equal(reloaded.difference, 0.1572)
  assert.equal(reloaded.last.行id, 11)
  assert.equal(reweighState({ ...doc, 明细: [{ 行id: 42, 重量: doc.复称合计 }] }).ready, false)
  const undone = reweighState({ ...doc, 复称明细: doc.复称明细.slice(0, -1), 复称合计: 20 })
  assert.equal(undone.ready, true)
  assert.equal(undone.last.行id, 10)
  assert.equal(undone.difference, 15)
})

test('投料、复称、签名页面可编译，操作提示均具备英日译文', () => {
  for (const file of ['MobileMixDoc.vue', 'MobileSemiPrintDoc.vue', 'MobileMixConfirm.vue', 'useMixScale.js']) {
    const src = readFileSync(new URL('../views/mobile/' + file, import.meta.url), 'utf8')
    if (file.endsWith('.vue')) {
      const { errors, descriptor } = parse(src, { filename: file })
      assert.deepEqual(errors, [])
      compileScript(descriptor, { id: file, inlineTemplate: true })
    }
    for (const [, key] of src.matchAll(/tt\('([^']+)'\)/g)) {
      assert.ok(en.biz[key], file + ' 缺英文 ' + key)
      assert.ok(ja.biz[key], file + ' 缺日文 ' + key)
    }
  }
})
