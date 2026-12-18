/**
 * mixScan.test.js — 扫码混料纯逻辑单测(2026-11-18;第四轮随两页结构改版)
 *
 * 每条断言都指向具体生产逻辑,改坏必红:
 *   · parseWorkOrderQr   → 工单码 `公司代码@工单号@(1000+行号)` 的解析与减 1000
 *   · toMixRows         → 后端 /px/mix/task 的明细 → 页面行(应投/实投/待投/已确认)
 *   · toSavedRows       → 已保存单据(/px/mix/doc,纸面口径字符串)→ 只读明细行
 *   · applyConfirm      → 同批追加、换批拦截、超投标记
 *   · checkScaleReading → 脏值(-1)/过期/跳动 的拦截
 *   · scaleReadingOf    → /dc/monitor 扁平 points 的形状归一(重量点位 / 状态 / 设备码)
 *   · mixProgress       → 「全部物料确认完毕才能提交」的判据
 *   · buildScanPayload  → 确认写入 POST /px/mix/scan 的字段名(与后端正文字段逐一对应)
 *   · checkMixParams / buildSaveDocPayload → 提交前工艺参数(图1:开始/结束时间、转速手填;
 *                                           2026-12-11 起物料水分不在这一组,见 checkMoisture)
 *   · checkMoisture      → 称重提交时的物料水分(必填,2026-12-11 用户口径「混完料才能填」)
 *   · buildMixSlipPayload → 混料单纸面载荷(《成型配料记录》横板 A4)
 *   · 页面静态检查       → 两个页面的文案都有英文译名;原生扫码只走 window.YjNative
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  parseWorkOrderQr,
  toMixRows,
  toSavedRows,
  applyConfirm,
  checkScaleReading,
  scaleReadingOf,
  scaleQty,
  mixProgress,
  buildScanPayload,
  buildMixSlipPayload,
  checkMixParams,
  buildSaveDocPayload,
  checkMoisture,
  normDateTime,
  MIX_PARAMS,
  MIX_MOISTURE,
  MIX_PAPER,
} from './mixScan.js'

test('parseWorkOrderQr:标准工单码 → 行号减 1000', () => {
  const r = parseWorkOrderQr('YJ@GD-2026-10-0220@1002')
  assert.equal(r.ok, true)
  assert.equal(r.company, 'YJ')
  assert.equal(r.orderNo, 'GD-2026-10-0220')
  assert.equal(r.lineNo, 2)
})

test('parseWorkOrderQr:行号 1001 → 1,1000 → 0', () => {
  assert.equal(parseWorkOrderQr('YJ@GD-1@1001').lineNo, 1)
  assert.equal(parseWorkOrderQr('YJ@GD-1@1000').lineNo, 0)
})

// 2026-11-18:领料单纸面二维码第 4 段 = 领料标记(A=组装 / M=混料);
//   扫码混料页仍按前 3 段取数,多一段不能把解析搞坏。
test('parseWorkOrderQr:带领料标记的第 4 段 ⇒ 前 3 段照旧,kind 带出来', () => {
  const mix = parseWorkOrderQr('0@GD-2026-10-0220@1002@M')
  assert.equal(mix.ok, true)
  assert.equal(mix.orderNo, 'GD-2026-10-0220')
  assert.equal(mix.lineNo, 2)
  assert.equal(mix.kind, '混料')
  assert.equal(parseWorkOrderQr('0@GD-2026-10-0220@1002@A').kind, '组装')
  assert.equal(parseWorkOrderQr('0@GD-2026-10-0220@1002').kind, '', '老的三段码 kind 为空')
})

test('parseWorkOrderQr:没有行号段 → lineNo=0(整单)', () => {
  const r = parseWorkOrderQr('YJ@GD-2026-10-0220')
  assert.equal(r.ok, true)
  assert.equal(r.orderNo, 'GD-2026-10-0220')
  assert.equal(r.lineNo, 0)
})

test('parseWorkOrderQr:不带 1000 前缀的裸行号也认', () => {
  assert.equal(parseWorkOrderQr('YJ@GD-1@3').lineNo, 3)
})

test('parseWorkOrderQr:空串/无工单号/行号非数字 → 拒绝', () => {
  assert.equal(parseWorkOrderQr('').reason, 'empty')
  assert.equal(parseWorkOrderQr('   ').reason, 'empty')
  assert.equal(parseWorkOrderQr('YJ').reason, 'no-order')
  assert.equal(parseWorkOrderQr('YJ@').reason, 'no-order')
  assert.equal(parseWorkOrderQr('YJ@GD-1@abc').reason, 'bad-line')
})

test('parseWorkOrderQr:扫到物料码(含 |)不该被当工单码', () => {
  // 物料码 YJ-SX-001|20261014001 没有 @ → 判为 no-order
  const r = parseWorkOrderQr('YJ-SX-001|20261014001')
  assert.equal(r.ok, false)
  assert.equal(r.reason, 'no-order')
})

test('parseWorkOrderQr:手敲的单号/产品名片段不走这里,交给页面的模糊查询', () => {
  // 2026-11-17 用户口径「扫码混料没有模糊查询的栏框」:非 @ 串 ⇒ 页面转 /px/workOrderList 模糊查,
  // 解析器本身仍然只认二维码,免得物料码被当成工单号
  assert.equal(parseWorkOrderQr('GD-2026-10-0221').reason, 'no-order')
  assert.equal(parseWorkOrderQr('0015').reason, 'no-order')
  assert.equal(parseWorkOrderQr('烧结炭棒').reason, 'no-order')
})

// ═══════════ 行模型(后端取数 → 页面行)═══════════

/** 后端 /px/mix/task 的明细形状(应投/实投由服务端按物料清单算好) */
const taskLines = () => ([
  { 行id: 11, 物料编号: 'YJ-TJHZ-001', 物料名称: '雅可比CS', 规格型号: '80-200', 单位: 'kg', 应投: 86.172, 实投: 0, 待投: 86.172, 物料批次: '', 已确认: false },
  { 行id: 0, 物料编号: 'YJ-YKRS-005', 物料名称: '活性炭', 规格型号: '椰壳', 单位: 'kg', 应投: 21.042, 实投: 0, 待投: 21.042, 物料批次: '', 已确认: false },
])

test('toMixRows:后端明细 → 页面行(编码/规格/单位/应投/实投/待投全部带过来)', () => {
  const rows = toMixRows(taskLines())
  assert.equal(rows.length, 2)
  assert.equal(rows[0].编码, 'YJ-TJHZ-001')
  assert.equal(rows[0].名称, '雅可比CS')
  assert.equal(rows[0].规格, '80-200')
  assert.equal(rows[0].单位, 'kg')
  assert.equal(rows[0].应投, 86.172)
  assert.equal(rows[0].待投, 86.172)
  assert.equal(rows[1].行id, 0)
  assert.equal(rows[1].已确认, false)
})

test('toMixRows:后端缺字段/空数组不炸(页面按空明细走)', () => {
  assert.deepEqual(toMixRows(null), [])
  assert.deepEqual(toMixRows([]), [])
  const row = toMixRows([{}])[0]
  assert.equal(row.编码, '')
  assert.equal(row.应投, 0)
  assert.equal(row.实投, 0)
  assert.equal(row.已确认, false)
})

test('toSavedRows:纸面口径的字符串重量 → 只读明细的数字行', () => {
  const rows = toSavedRows([
    { 序号: '1', 物料编号: 'YJ-TJHZ-001', 物料名: '雅可比CS', 应投重量: '86.172', 实投重量: '86.172', 物料批次: '20261118001', 添加比例: '80.38%', 规格型号: '80-200', 单位: 'kg' },
  ])
  assert.equal(rows[0].编码, 'YJ-TJHZ-001')
  assert.equal(rows[0].名称, '雅可比CS')
  assert.equal(rows[0].应投, 86.172)
  assert.equal(rows[0].实投, 86.172)
  assert.equal(rows[0].批号, '20261118001')
  assert.equal(rows[0].比例, '80.38%')
  assert.equal(rows[0].单位, 'kg')
})

test('toSavedRows:手机只读记录保留原版比例和物料行，额外称量不另起行', () => {
  const line = { 物料编号: 'A', 添加比例: '40.00%', 应投重量: '4', 实投重量: '4.02', 物料批次: 'B1' }
  const [saved] = toSavedRows([{
    ...line, 配方比例: '45%', 本锅应投比例: '40.00%', 实际投料比例: '40.20%',
    称量明细: [{ 重量: 2 }, { 重量: 2.02 }],
  }])
  assert.deepEqual(saved, { ...toSavedRows([line])[0], 工艺比例: '45%' })
  assert.equal(saved.比例, '40.00%')
})

test('applyConfirm:同料同批追加，重试取服务端累计，换批不改原行', () => {
  const rows = toMixRows(taskLines())
  const code = 'YJ-TJHZ-001'
  applyConfirm(rows, { code, qty: 80, batch: 'A' })
  applyConfirm(rows, { code, qty: 6.172, batch: 'A' })
  assert.equal(rows[0].实投, 86.172)
  assert.equal(rows[0].待投, 0)
  assert.ok(rows[0].已确认)
  applyConfirm(rows, { code, qty: 6.172, batch: 'A', total: 86.172 })
  assert.equal(applyConfirm(rows, { code, qty: 1, batch: 'B' }).reason, 'batch')
  assert.equal(rows[0].实投, 86.172)
  assert.equal(rows[0].批号, 'A')
})

test('尾锅只补缺料，全部投足后不能再提交', () => {
  const lines = toMixRows([{ 物料编号: '满', 本批应投: 0 }, { 物料编号: '补', 本批应投: .02 }])
  assert.deepEqual(mixProgress(lines), { ok: false, total: 1, done: 0, missing: ['补'] })
  applyConfirm(lines, { code: '补', qty: .02 })
  assert.equal(mixProgress(lines).ok, true)
  assert.equal(mixProgress(lines.slice(0, 1)).ok, false)
})

test('称量带上扫码批次、当锅序号及防重请求号，提交也要核对锅次', () => {
  const order = { 已混批次: 3 }
  const body = buildScanPayload({ order, requestId: 'weigh-1', batch: 'L07', qty: 2, maxWeight: 10 })
  assert.equal(body.请求号, 'weigh-1')
  assert.equal(body.物料批次, 'L07')
  assert.equal(body.本次锅次, 4)
  assert.equal(body.最大混料重量, 10)
  assert.equal(buildSaveDocPayload({ order }).本次锅次, 4)
})

test('applyConfirm:只按编码匹配 —— 码里的批号不参与过滤,但会记到行上', () => {
  const rows = toMixRows(taskLines())
  const r = applyConfirm(rows, { code: 'YJ-YKRS-005', qty: 21, batch: '20261118002' })
  assert.equal(r.ok, true)
  assert.equal(r.index, 1)
  assert.equal(rows[1].批号, '20261118002')
})

test('applyConfirm:编码不在物料清单里 → miss,不改动任何行', () => {
  const rows = toMixRows(taskLines())
  const r = applyConfirm(rows, { code: 'X-999', qty: 2 })
  assert.equal(r.ok, false)
  assert.equal(r.reason, 'miss')
  assert.equal(rows[0].实投, 0)
})

test('applyConfirm:数量 <=0 或非数字 → no-qty', () => {
  const rows = toMixRows(taskLines())
  assert.equal(applyConfirm(rows, { code: 'YJ-TJHZ-001' }, 0).reason, 'no-qty')
  assert.equal(applyConfirm(rows, { code: 'YJ-TJHZ-001' }, -1).reason, 'no-qty')
  assert.equal(applyConfirm(rows, { code: 'YJ-TJHZ-001' }, 'abc').reason, 'no-qty')
})

test('applyConfirm:超投不拦死,但待投为负且标 exceed', () => {
  const rows = toMixRows(taskLines())
  const r = applyConfirm(rows, { code: 'YJ-TJHZ-001', qty: 90 })
  assert.equal(r.ok, true)
  assert.equal(r.exceed, true)
  assert.equal(rows[0].待投, -3.828)
})

test('checkScaleReading:正常稳定读数通过', () => {
  const now = 1000000
  const r = checkScaleReading({ value: 9.44, at: new Date(now - 1000) }, null, { now })
  assert.equal(r.ok, false)   // 无 stable 标志且无上一次 → 不稳定
  const r2 = checkScaleReading({ value: 9.44, at: new Date(now - 1000), stable: true }, null, { now })
  assert.equal(r2.ok, true)
  assert.equal(r2.value, 9.44)
})

test('checkScaleReading:连续两次一致才认稳定', () => {
  const now = 1000000
  const prev = { value: 9.44, at: new Date(now - 2000) }
  const r = checkScaleReading({ value: 9.44, at: new Date(now - 1000) }, prev, { now })
  assert.equal(r.ok, true)
  // 跳动的值不认
  const r2 = checkScaleReading({ value: 9.51, at: new Date(now - 1000) }, prev, { now })
  assert.equal(r2.ok, false)
  assert.equal(r2.reason, 'unstable')
})

test('checkScaleReading:库里出现过的 -1 脏值必须拦下', () => {
  const now = 1000000
  const r = checkScaleReading({ value: -1, at: new Date(now - 500), stable: true }, null, { now })
  assert.equal(r.ok, false)
  assert.equal(r.reason, 'negative')
})

test('checkScaleReading:0 也拦下(空秤)', () => {
  const now = 1000000
  assert.equal(checkScaleReading({ value: 0, at: new Date(now - 500) }, null, { now }).reason, 'negative')
})

test('checkScaleReading:过期读数(超窗口)→ stale', () => {
  const now = 1000000
  const r = checkScaleReading({ value: 9.44, at: new Date(now - 30000), stable: true }, null, { now, windowMs: 10000 })
  assert.equal(r.ok, false)
  assert.equal(r.reason, 'stale')
})

test('checkScaleReading:非数字/无时间 → 拒绝', () => {
  const now = 1000000
  assert.equal(checkScaleReading({ value: 'x', at: new Date(now) }, null, { now }).reason, 'no-value')
  assert.equal(checkScaleReading({ value: 5 }, null, { now }).reason, 'stale')
})

test('scaleReadingOf:扁平 points 里取「重量」点位(2026-10-21 的踩坑结构)', () => {
  const r = scaleReadingOf({ data: { deviceCode: 'DZ-001', points: [
    { name: '温度', valueNum: 25, unit: 'C', at: '2026-11-18T09:00:00', status: 'normal' },
    { name: '重量(kg)', valueNum: 0.39, unit: 'kg', at: '2026-11-18T09:00:01', status: 'normal' },
  ] } })
  assert.equal(r.value, 0.39)
  assert.equal(r.stable, true)
  assert.equal(r.deviceCode, 'DZ-001')
})

test('电子秤换算为 kg 后再按物料单位记实投，同一重量不受单位影响', () => {
  const reading = scaleReadingOf({ points: [{ name: '重量', valueNum: 390, unit: 'g' }] })
  assert.equal(reading.value, 0.39)
  assert.equal(scaleQty(reading.value, 'g'), 390)
  assert.equal(scaleQty(reading.value, '公斤'), .39)
  assert.equal(scaleQty(10, '吨'), .01)
})

test('scaleReadingOf:没有点位/没有重量列 → null(页面显示「等待称重」)', () => {
  assert.equal(scaleReadingOf({ data: {} }), null)
  assert.equal(scaleReadingOf(null), null)
})

test('scaleReadingOf:非 normal 状态不算稳定(报警/超限不取值)', () => {
  const r = scaleReadingOf({ points: [{ name: '重量', valueNum: 2, unit: 'kg', status: 'alarm' }] })
  assert.equal(r.value, 2)
  assert.equal(r.stable, false)
})

test('mixProgress:每一行都确认过才可提交', () => {
  const rows = toMixRows(taskLines())
  assert.deepEqual(mixProgress(rows).ok, false)
  assert.equal(mixProgress(rows).total, 2)
  assert.equal(mixProgress(rows).done, 0)
  applyConfirm(rows, { code: 'YJ-TJHZ-001', qty: 86.172 })
  assert.equal(mixProgress(rows).done, 1)
  assert.deepEqual(mixProgress(rows).missing, ['YJ-YKRS-005'])
  applyConfirm(rows, { code: 'YJ-YKRS-005', qty: 21 })
  assert.equal(mixProgress(rows).ok, false)
  assert.equal(mixProgress(rows, true).ok, true, '旧版只读记录仍按已提交的实投展示')
  applyConfirm(rows, { code: 'YJ-YKRS-005', qty: 0.042 })
  assert.equal(mixProgress(rows).ok, true)
  assert.deepEqual(mixProgress(rows).missing, [])
})

test('mixProgress:空清单不算 ok(没有可确认的料也不能提交空单)', () => {
  assert.equal(mixProgress([]).ok, false)
  assert.equal(mixProgress(null).ok, false)
})

test('buildScanPayload:字段名与后端 /px/mix/scan 一致,含 计划用量 与 实际用量', () => {
  const order = { 工单号: 'GD-2026-10-0089', 工单行号: 3, 工单行id: 88, 产品编码: 'A-32-01', 产品名称: '炭棒' }
  const line = { 编码: 'YJ-TJHZ-001', 名称: '雅可比CS', 单位: 'kg', 应投: 226.18 }
  const body = buildScanPayload({ order, line, qty: 226.1849, batch: '20261118001', maxWeight: 12 })
  assert.equal(body.工单号, 'GD-2026-10-0089')
  assert.equal(body.工单行号, 3)
  assert.equal(body.工单行id, 88)
  assert.equal(body.产品编码, 'A-32-01')
  assert.equal(body.物料编号, 'YJ-TJHZ-001')
  assert.equal(body.物料名称, '雅可比CS')
  assert.equal(body.计划用量, 226.18)
  assert.equal(body.实际用量, 226.1849)   // 4 位收敛
  assert.equal(body.物料批次, '20261118001')  // 物料码里的批号要落库(纸面「物料批次」列)
  assert.equal(body.单位, 'kg')
  // 页面内缓存的最大混料重量随请求带上(服务端现算本批应投,不落库)
  assert.equal(body.最大混料重量, 12)
})

test('buildScanPayload:没有行 id 时不下发该字段(后端 longOrNull 会兜底)', () => {
  const body = buildScanPayload({
    order: { 工单号: 'GD-1', 工单行号: 1, 工单行id: 0 },
    line: { 编码: 'M-1', 应投: 1 },
    qty: 1,
  })
  assert.equal(body.工单行id, undefined)
  assert.equal(body.物料批次, '')   // 没扫到码(手输数量)时批次为空,不是 undefined
})

test('buildMixSlipPayload:专用纸表 = 《成型配料记录》横板 A4 的抬头 + 物料行', () => {
  const payload = buildMixSlipPayload({
    docNo: 'PL2611180001',
    data: {
      标题: '成型配料记录',
      文件编码: 'YJ-QR-147',
      单据编号: 'PL2611180001',
      车间: '成型1线',
      产品编号: 'A-45-01',
      配方版本号: '',
      开始时间: '2026-11-18 09:01:02',
      结束时间: '2026-11-18 09:20:00',
      混料主单号: 'HL14',
      配料批次号: '2026111801',
      配料人: 'admin',
      单据日期: '2026-11-18 09:01:02',
      明细: [{ 物料编号: 'YJ-TJHZ-001', 物料名: '雅可比CS', 添加比例: '18.67%', 应投重量: '86.172', 实投重量: '86.172', 物料批次: '20261118001' }],
    },
  })
  assert.equal(payload.标题, '成型配料记录')
  assert.equal(payload.领料单号, 'PL2611180001')      // 任务单号(打印缓存/站点列表认单)
  assert.equal(payload.打印日期, '2026-11-18')
  assert.equal(payload.纸面.车间, '成型1线')
  assert.equal(payload.纸面.产品编号, 'A-45-01')
  assert.equal(payload.纸面.配料批次号, '2026111801')
  assert.ok(!('混料主单号' in payload.纸面) && !('混料记录号' in payload.纸面))
  assert.equal(payload.纸面.文件编码, 'YJ-QR-147')
  assert.equal(payload.纸面.序号, 1)
  assert.equal(payload.明细.length, 1)
  assert.equal(payload.明细[0].物料批次, '20261118001')
})

test('buildMixSlipPayload:后端缺字段时给空串/默认抬头(纸表照样画格子)', () => {
  const payload = buildMixSlipPayload({ docNo: 'PL1', data: {} })
  assert.equal(payload.纸面.标题, '成型配料记录')
  assert.equal(payload.纸面.文件编码, 'YJ-QR-147')
  assert.equal(payload.纸面.配料批次号, 'PL1')     // 没有配料批次号就用单号兜
  assert.equal(payload.纸面.车间, '')
  assert.deepEqual(payload.明细, [])
  assert.equal(payload.打印日期, '')
})

test('MIX_PAPER:纸样口径固定(标题/文件编码/横板 A4)', () => {
  assert.equal(MIX_PAPER.标题, '成型配料记录')
  assert.equal(MIX_PAPER.文件编码, 'YJ-QR-147')
  assert.equal(MIX_PAPER.纸张.w, '297mm')
  assert.equal(MIX_PAPER.纸张.h, '210mm')
})

/* ── 工艺参数(2026-12-06 图1「配料记录格式要求」;2026-12-11 物料水分挪到称重提交) ── */

test('MIX_PARAMS:提交前三个手填格 = 开始时间 / 结束时间 / 转速(物料水分不在此)', () => {
  assert.deepEqual(MIX_PARAMS.map((p) => p.key), ['开始时间', '结束时间', '转速'])
  assert.deepEqual(MIX_PARAMS.filter((p) => p.required).map((p) => p.key), ['开始时间', '结束时间'],
    '开始/结束时间必填(有扫码时间兜底,填了才能出纸);转速选填')
  // 用户口径 2026-12-11「这个水分是混完料才能填的,需要修改一下填写位置」
  // ⇒ 物料水分必须离开「提交本锅」这一组,改由称重提交时填(见下面 MIX_MOISTURE / 称重页守卫)
  assert.equal(MIX_PARAMS.some((p) => p.key === '物料水分'), false, '物料水分不许留在提交前工艺参数里')
})

test('MIX_MOISTURE:物料水分在称重提交时填,且必填(2026-12-11 用户口径)', () => {
  assert.equal(MIX_MOISTURE.key, '物料水分')
  assert.equal(MIX_MOISTURE.required, true, '用户确认过「水分应该是必填了」')
  assert.equal(MIX_MOISTURE.placeholder, '如 8.5%（必填）')
})

test('checkMoisture:必填 + 去空格 + 30 字上限(列宽 nvarchar(30))', () => {
  assert.deepEqual(checkMoisture(''), { ok: false, value: '', reason: 'missing' })
  assert.deepEqual(checkMoisture('   '), { ok: false, value: '', reason: 'missing' })
  assert.deepEqual(checkMoisture(null), { ok: false, value: '', reason: 'missing' })
  assert.deepEqual(checkMoisture(' 8.5% '), { ok: true, value: '8.5%', reason: '' })
  assert.deepEqual(checkMoisture('8.5'), { ok: true, value: '8.5', reason: '' })
  const long = '8'.repeat(31)
  assert.equal(checkMoisture(long).ok, false, '超 30 字当场拦(别让库报 8152 截断)')
  assert.equal(checkMoisture(long).reason, 'too-long')
  assert.equal(checkMoisture('8'.repeat(30)).ok, true, '正好 30 字放行')
})

test('normDateTime:时间控件的 T/斜杠/只有日期 都归一成 yyyy-MM-dd HH:mm(与后端 parseTs 同口径)', () => {
  assert.equal(normDateTime('2026-12-06T09:01'), '2026-12-06 09:01')
  assert.equal(normDateTime('2026/12/06 09:01:33'), '2026-12-06 09:01')
  assert.equal(normDateTime('2026-12-06'), '2026-12-06 00:00')
  assert.equal(normDateTime(''), '')
  assert.equal(normDateTime(null), '')
})

test('checkMixParams:缺开始/结束时间拦下来并点名缺哪个', () => {
  const r = checkMixParams({ 开始时间: '', 结束时间: '', 转速: '1200', 物料水分: '' })
  assert.equal(r.ok, false)
  assert.equal(r.reason, 'missing')
  assert.deepEqual(r.missing, ['开始时间', '结束时间'])
})

test('checkMixParams:结束早于开始 当场拒绝', () => {
  const r = checkMixParams({ 开始时间: '2026-12-06 10:20', 结束时间: '2026-12-06 09:01' })
  assert.equal(r.ok, false)
  assert.equal(r.reason, 'end-before-start')
})

test('checkMixParams:转速选填,空着也放行(水分不在这组,2026-12-11)', () => {
  const r = checkMixParams({ 开始时间: '2026-12-06 09:01', 结束时间: '2026-12-06 09:20' })
  assert.equal(r.ok, true)
  assert.deepEqual(r.values, { 开始时间: '2026-12-06 09:01', 结束时间: '2026-12-06 09:20', 转速: '' })
})

test('buildSaveDocPayload:提交体带工艺参数 + 页面内缓存的最大混料重量,字段名与后端 saveDoc 逐字对应', () => {
  const body = buildSaveDocPayload({
    order: { 工单号: 'GD-2026-12-0001', 工单行号: 2, 工单行id: 9 },
    params: { 开始时间: '2026-12-06T09:01', 结束时间: '2026-12-06 09:20', 转速: ' 1200 ' },
    maxWeight: 10,
  })
  assert.deepEqual(body, {
    工单号: 'GD-2026-12-0001',
    工单行号: 2,
    最大混料重量: 10,
    开始时间: '2026-12-06 09:01',
    结束时间: '2026-12-06 09:20',
    转速: '1200',
  })
  // 物料水分 2026-12-11 起改在称重提交时填 ⇒ 提交体**不许**再带(服务端 COALESCE 保旧值,老 App 带也不丢)
  assert.ok(!('物料水分' in body), '提交本锅不再带物料水分')
  // 不填最大混料重量 → 0(服务端按"一锅混完剩余"处理),字段仍然在场
  assert.equal(buildSaveDocPayload({ order: { 工单号: 'GD-1' }, params: {} }).最大混料重量, 0)
  // 确认人由服务端按提交账号自动写(图1「扫码后按账户自动填」)⇒ 前端不传
  assert.ok(!('确认人' in body))
})

test('buildMixSlipPayload:序号按服务端给的锅次印,缺省才是 1', () => {
  const p1 = buildMixSlipPayload({ docNo: 'PL1', data: { 序号: 3 } })
  assert.equal(p1.纸面.序号, 3)
  const p2 = buildMixSlipPayload({ docNo: 'PL1', data: {} })
  assert.equal(p2.纸面.序号, 1)
})

test('扫码混料两个页面(列表 + 明细):每个 tt() 文案都有英文译名', () => {
  const here = dirname(fileURLToPath(import.meta.url))
  const en = readFileSync(join(here, '../i18n/locales/en.js'), 'utf8')
  const pages = ['MobileMixScan.vue', 'MobileMixDoc.vue', 'MobileMixConfirm.vue', 'MobileMixQuery.vue']
  let total = 0
  for (const page of pages) {
    const vue = readFileSync(join(here, '../views/mobile/', page), 'utf8')
    const keys = [...vue.matchAll(/tt\('([^']+)'\)/g)].map((m) => m[1])
    total += keys.length
    const missing = [...new Set(keys)].filter((k) => !en.includes(`'${k}'`) && !en.includes(`"${k}"`))
    assert.deepEqual(missing, [], `${page} 这些文案缺英文译名: ` + missing.join(' / '))
  }
  assert.ok(total > 50, '两个页面的文案不该被抽空')
})

test('扫码混料明细页:扫物料码只解锁(走 scanMaterial),确认才走 scan 落库', () => {
  const here = dirname(fileURLToPath(import.meta.url))
  const vue = readFileSync(join(here, '../views/mobile/MobileMixDoc.vue'), 'utf8')
  // 「解锁」与「确认」是两个动作(2026-11-18 第四轮用户口径),别又合并成一个
  assert.match(vue, /\/px\/mix\/scanMaterial/, '扫物料码必须走 /px/mix/scanMaterial(只校验不落库)')
  assert.match(vue, /\/px\/mix\/scan`|'\/px\/mix\/scan'/, '「确认」才走 /px/mix/scan 写入')
  assert.match(vue, /\/px\/mix\/save/, '提交走 /px/mix/save')
  // 每项都必须已称且达标。
  assert.match(vue, /:disabled="!weighed\.ok \|\| saving \|\| matLoading \|\| !!cur \|\| !!pending \|\| loading"/, '提交前必须确认完毕，且不能有尚未选择原料的扫码')
  // 秤值要真的被读(不是只显示)
  assert.match(vue, /useMixScale\(/, '电子秤读数必须参与取数')
})

test('扫码混料明细页:提交前填工艺参数 + 提交体走 buildSaveDocPayload(图1 口径;2026-12-11 水分搬走)', () => {
  const here = dirname(fileURLToPath(import.meta.url))
  const vue = readFileSync(join(here, '../views/mobile/MobileMixDoc.vue'), 'utf8')
  // 2026-12-06 图1「开始/结束时间、转速 = 手动输入」⇒ 页面上必须有这三个输入点
  assert.match(vue, /v-model="params\.开始时间"/, '开始时间手填')
  assert.match(vue, /v-model="params\.结束时间"/, '结束时间手填')
  assert.match(vue, /v-model="params\.转速"/, '转速(2026-12-06 起是「可选可输」的下拉)')
  // 🔴 2026-12-11 用户口径「这个水分是混完料才能填的」⇒ 提交页不许再有物料水分输入框
  assert.doesNotMatch(vue, /v-model="params\.物料水分"/, '物料水分已从「提交本锅」搬走')
  assert.doesNotMatch(vue.replace(/<!--[\s\S]*?-->/g, ''), /如 8\.5%（选填）/, '选填水分的输入框/占位符一并删掉')
  // 但只读页仍要摆出这一格(它由称重提交那一步填,提交时为空是正常的)
  assert.match(vue, /head\.物料水分/, '只读页仍显示落库的物料水分')
  // 转速做成选项:候选取服务端历史值(转速选项),且允许手输新的
  assert.match(vue, /speedOptions/, '转速候选要取自 /px/mix/task 的 转速选项')
  // 用 el-autocomplete(不是 el-select 的 allow-create):后者实测会吞掉"输入后直接提交"的值。
  // ⚠ 只查**去掉注释**后的模板 —— 注释里正解释"为什么不用 allow-create",直接匹配整文件会假红。
  const tplOnly = vue.replace(/<!--[\s\S]*?-->/g, '')
  assert.match(tplOnly, /el-autocomplete/, '转速用 el-autocomplete(输入即取值,不会吞输入)')
  assert.match(tplOnly, /:fetch-suggestions="querySpeeds"/, '候选由 speedOptions 过滤给出')
  assert.doesNotMatch(tplOnly, /allow-create/, 'el-select + allow-create 会吞输入,禁止再用')
  // 缺格不许提交,提交体必须由纯函数组装(字段名与后端 saveDoc 逐字对应,单测已钉)
  assert.match(vue, /checkMixParams\(/, '提交前必须过 checkMixParams 校验')
  assert.doesNotMatch(vue, /confirmDifference|已确认偏差|确认偏差并提交/)
  assert.match(vue, /buildSaveDocPayload\(\{\s*order: head\.value, params: params\.value, maxWeight: Number\(maxWeightText\.value\) \|\| 0,\s*\}\)/,
    '提交体必须由 buildSaveDocPayload 组装,并带上页面内缓存的最大混料重量')
})

test('扫码混料明细页:手机端**不打混料报表**,提交后进半成品称重/打标(2026-12-06;2026-12-09 改为停在本页给结果卡)', () => {
  const here = dirname(fileURLToPath(import.meta.url))
  const vue = readFileSync(join(here, '../views/mobile/MobileMixDoc.vue'), 'utf8')
  // 用户口径:「现在手机端不用打印报表了……点击提交,混料记录那边就要有记录,然后就跳转等待重新成品秤重,
  //   打印半成品的标识卡。」⇒ 这一页不许再出现混料单打印(printSlip / MIX_SLIP / 打印次数累加)
  assert.doesNotMatch(vue, /printSlip/, '手机端不再调打印通道')
  assert.doesNotMatch(vue, /\/px\/mix\/printed/, '不再累加混料单打印次数')
  assert.doesNotMatch(vue, /提交并打印/, '底栏文案不再是「提交并打印」')
  // 2026-12-09:一个工单行可以混很多锅 ⇒ 提交后**不再强制跳走**,结果卡上给两条路
  assert.match(vue, /goSemiPrintBy\(lastBatch\.单据编号\)/, '结果卡要能进这一锅的半成品称重页')
  assert.match(vue, /继续下一锅/, '结果卡要能直接接着混下一锅')
  assert.doesNotMatch(vue.replace(/<!--[\s\S]*?-->/g, ''), /router\.replace\(\{\s*path: '\/panelx\/list\/MOBILE_SEMI_PRINT\/doc'/,
    '提交后不许再自动 replace 到称重页(现场还没决定是去称重还是继续混)')
  // 已保存单据的底栏给「去称重 / 打半成品标」,而不是补打印
  assert.match(vue, /goSemiPrint/, '只读页要能直接进半成品称重')
  assert.match(vue, /去称重 \/ 打半成品标/, '底栏文案')
})

test('扫码混料明细页:分锅混料 —— 最大混料重量只在页面内缓存 + 本批应投 + 提交本锅(2026-12-09)', () => {
  const here = dirname(fileURLToPath(import.meta.url))
  const vue = readFileSync(join(here, '../views/mobile/MobileMixDoc.vue'), 'utf8')
  const tpl = vue.replace(/<!--[\s\S]*?-->/g, '')
  // 用户口径(2026-12-09 二次修正):「这个不需要写库,只需要在页面内缓存」
  // ⇒ 不允许有 /px/mix/weight 这种落库动作,也不许回填库里的值;值只随 task/scan/save 带上去
  assert.match(tpl, /最大混料重量/, '页面上要有最大混料重量')
  assert.doesNotMatch(vue, /\/px\/mix\/weight/, '最大混料重量不写库(只在页面内缓存)')
  assert.doesNotMatch(vue, /最大混料重量: Number\(d\.最大混料重量\)/, '不从服务端回填最大混料重量(服务端不存)')
  assert.match(vue, /maxWeight: Number\(maxWeightText\.value\) \|\| 0/, '取数(task)要带上页面内的最大混料重量')
  assert.match(tpl, /本批应投/, '明细主口径 = 本批应投(不是整单应投)')
  assert.match(tpl, /剩余应投合计/, '要显示还剩多少')
  assert.match(tpl, /本锅混料重量/, '要显示这一锅多重')
  assert.match(tpl, /提交本锅/, '按钮文案改成提交本锅')
  assert.match(tpl, /配料批次号/, '结果卡/只读页要能看到配料批次号')
  // 只读单还有剩余时,底栏直接「继续下一锅」(不用回列表重扫工单码)
  assert.match(vue, /remainInfo/, '只读页要查这一工单行还剩多少')
  assert.match(vue, /continueNextFromDoc/, '只读页要能接着开下一锅')
})

test('toMixRows:分锅口径 —— 本批应投优先,老后端缺该字段就退回整单应投(2026-12-09)', () => {
  const rows = toMixRows([
    { 物料编号: 'A', 应投: 10.3, 本批应投: 5, 实投: 2, 已投: 5, 剩余应投: 5.3 },
    { 物料编号: 'B', 应投: 6.18, 实投: 1 },
  ])
  assert.equal(rows[0].本批应投, 5, '有本批应投就用它')
  assert.equal(rows[0].待投, 3, '待投按本批应投算')
  assert.equal(rows[0].剩余应投, 5.3)
  assert.equal(rows[1].本批应投, 6.18, '老后端(没有本批应投)→ 退回整单应投,行为与改造前一致')
  assert.equal(rows[1].待投, 5.18)
})

test('toSavedRows:已提交单据的「应投重量」就是这一锅 ⇒ 只读页本批应投不空(2026-12-09)', () => {
  const rows = toSavedRows([{ 物料编号: 'A', 应投重量: '5', 实投重量: '5.02' }])
  assert.equal(rows[0].本批应投, 5, '纸面应投重量 → 本批应投(否则只读页数量格显示「—」)')
  assert.equal(rows[0].实投, 5.02)
})


test('扫码混料明细页:已投/剩余按前面各锅的实投计算(2026-12-10 用户口径)', () => {
  const here = dirname(fileURLToPath(import.meta.url))
  const vue = readFileSync(join(here, '../views/mobile/MobileMixDoc.vue'), 'utf8')
  const tpl = vue.replace(/<!--[\s\S]*?-->/g, '')
  // 用户原话:「这个计算的剩余投料重量是根据当前的最大投料重量来的,但是实际投的重量会存在些许偏差值,
  //   这个剩余应投合计重量需要实现是按照前面实际投的重量计算,而不是填写的理论当前锅数最大投料重量计算。」
  // ⇒ 算法全在服务端(取实投),页面只负责展示 + 把口径讲清楚,不许自己拿最大混料重量去推剩余
  assert.match(tpl, /不按填写的最大混料重量/, '页面要讲清「已投/剩余按实投算」')
  assert.match(vue, /已投合计: Number\(d\.已投合计\) \|\| 0/, '已投合计取服务端回包(不本地推算)')
  assert.match(vue, /剩余应投合计: Number\(d\.剩余应投合计\) \|\| 0/, '剩余应投合计取服务端回包(不本地推算)')
})

test('扫码混料列表页:没有独立的「半成品称重 · 打标」入口卡,称重挂在单据行内(2026-12-08 用户口径)', () => {
  const here = dirname(fileURLToPath(import.meta.url))
  const vue = readFileSync(join(here, '../views/mobile/MobileMixScan.vue'), 'utf8')
  // 用户口径:「这个(顶部入口卡)要包在整个流程里,不要再出现了」
  // ⇒ 卡片本身 / 「打开待称重 / 待打标单据」按钮 / goSemiPrint 都必须消失
  const tplOnly = vue.replace(/<!--[\s\S]*?-->/g, '')
  assert.doesNotMatch(tplOnly, /打开待称重 \/ 待打标单据/, '独立入口卡已删除')
  assert.doesNotMatch(tplOnly, /goSemiPrint/, '不再有单独跳"半成品清单"的函数')
  // 但称重仍在流程里:已完成的每一单行内直接进**这一单**的称重页
  assert.match(tplOnly, /去称重 \/ 打半成品标/, '单据行内给称重入口')
  assert.match(tplOnly, /goWeigh\(d\.单据编号\)/, '点的是这一单,不是另开一张清单')
  assert.match(vue, /MOBILE_SEMI_PRINT\/doc', query: \{ docNo: no, from: 'mix' \}/,
    '进的是这一单的称重页(同提交后的落点)')
})

test('扫码混料列表页:已完成单据上直接「补打标识卡」(2026-12-07 用户口径)', () => {
  const here = dirname(fileURLToPath(import.meta.url))
  const vue = readFileSync(join(here, '../views/mobile/MobileMixScan.vue'), 'utf8')
  // 「补打印标识卡,直接改成在已完成订单单据里面打印就可以」⇒ 不用再进半成品页
  assert.match(vue, /reprintLabels/, '已完成行要有补打动作')
  assert.match(vue, /补打标识卡/, '按钮文案')
  assert.match(vue, /@click\.stop="reprintLabels\(d\)"/, '点补打不能顺带点进明细页')
  assert.match(vue, /printPieceLabels/, '出纸走共用模块 business/semiLabelPrint.js')
  assert.match(vue, /\/px\/semi\/print\/doc/, '取这一单的件')
  // 没有件时:不打空标签,也不把人推去"独立清单",直接进这一单的称重页(2026-12-08)
  const code = vue
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
  assert.doesNotMatch(code, /ElMessage\.warning/, '不再给"先去别处称重"的提示(那是死路)')
  assert.match(code, /if \(!pieces\.length\) \{\s*goWeigh\(no\)/, '没有件 → 直接进这一单的称重页')
})

test('半成品标识卡出纸:单据页与列表页共用同一份实现(禁止各写一套)', () => {
  const here = dirname(fileURLToPath(import.meta.url))
  const docVue = readFileSync(join(here, '../views/mobile/MobileSemiPrintDoc.vue'), 'utf8')
  assert.match(docVue, /printPieceLabels/, '「半成品称重 · 打标」单据页走共用模块')
  assert.doesNotMatch(docVue, /printInPage/, '页面里不许再自己调打印层(版式/口径会分叉)')
  assert.doesNotMatch(docVue, /semiLabelHtml/, '标签 HTML 由共用模块拼')
})

test('半成品称重页:物料水分改到这里填且必填(2026-12-11 用户口径「混完料才能填」)', () => {
  const here = dirname(fileURLToPath(import.meta.url))
  const vue = readFileSync(join(here, '../views/mobile/MobileSemiPrintDoc.vue'), 'utf8')
  assert.match(vue, /v-model="moisture"/, '称重提交这一页要有物料水分输入框')
  assert.match(vue, /moistureOk/, '必填判据')
  assert.match(vue, /:disabled="!weigh.ready \|\| !moistureOk \|\| busy \|\| loading"/, '水分必填，确认的是已记录的秤次')
  assert.match(vue, /checkMoisture\(/, '走共用校验(去空格 / 30 字上限)')
  assert.match(vue, /物料水分: m\.value/, '称重提交的请求体要带物料水分')
  assert.match(vue, /if \(m && \(piece\.value \|\| !moisture\.value\)\) moisture\.value = m/, '已落库的水分回填且不覆盖草稿')
  assert.match(vue, /head\.物料水分|d\.物料水分/, '从 /px/semi/print/doc 读回已填的水分')
})

test('半成品称重页:每个 tt() 文案都有英文译名', () => {
  const here = dirname(fileURLToPath(import.meta.url))
  const vue = readFileSync(join(here, '../views/mobile/MobileSemiPrintDoc.vue'), 'utf8')
  const en = readFileSync(join(here, '../i18n/locales/en.js'), 'utf8')
  const keys = [...vue.matchAll(/tt\('([^']+)'\)/g)].map((m) => m[1])
  const missing = [...new Set(keys)].filter((k) => !en.includes(`'${k}'`) && !en.includes(`"${k}"`))
  assert.deepEqual(missing, [], '半成品称重页这些文案缺英文译名: ' + missing.join(' / '))
})

test('扫码混料扫码:只走 YjNative 桥,不再用 @capacitor-mlkit(手搓壳没装这个原生插件)', () => {
  const here = dirname(fileURLToPath(import.meta.url))
  const src = readFileSync(join(here, 'nativeScan.js'), 'utf8')
  // 注释里可以提这个插件(解释事故原因),所以只看去掉注释后的代码
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  assert.match(code, /window\.YjNative\.scan\(\)/, '原生扫码必须调 window.YjNative.scan()')
  assert.match(code, /__yjScanResult/, '结果由壳回调 window.__yjScanResult(code, ok)')
  // 手搓壳里没有这个原生实现,一调必抛 "This plugin method is not available on this platform."
  assert.doesNotMatch(code, /@capacitor-mlkit/, 'ML Kit 插件不该再被引入')
  assert.doesNotMatch(code, /BarcodeScanner/, '不该再调 BarcodeScanner.*')
})
