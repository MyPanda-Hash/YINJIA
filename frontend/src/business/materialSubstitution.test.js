import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, compileScript } from 'vue/compiler-sfc'
import { substitutionError, substitutionScan } from './materialSubstitution.js'
import { parseBarcode } from './scanPick.js'
import { applyConfirm, buildMixSlipPayload, buildScanPayload, mixProgress, toMixRows, toSavedRows } from './mixScan.js'
import { issueDraftPayload, issueDraft, remainingPick } from './mobilePick.js'
import { applyReturn, returnProgress, returnSourceKey, toReturnRows } from './mobileReturn.js'
import { toSheetView } from './mixRecordRows.js'
import { matchesRecord, traceSections } from './productionTrace.js'
import en from '../i18n/locales/en.js'
import ja from '../i18n/locales/ja.js'

function recipe() {
  return toMixRows(['A', 'B', 'C', 'D'].map(物料编号 => ({
    物料编号, 应投: 20, 本批应投: 10, 实投: 物料编号 === 'C' ? 0 : 10,
    可替代料: 物料编号 === 'C' ? [{ 物料编号: 'E' }, { 物料编号: 'F' }] : [],
  })))
}

test('原料和两个替代料都能抵扣同一行，批号跟实物，重复回填不加量', () => {
  for (const code of ['C', 'E', 'F']) {
    const rows = recipe()
    const { original } = substitutionScan(rows, code, code)
    assert.equal(original, 'C')
    assert.deepEqual(mixProgress(rows), { ok: false, total: 4, done: 3, missing: ['C'] })
    const line = { 编码: code, 原物料编号: original, 本批应投: 10 }
    const body = buildScanPayload({ order: { 已混批次: 1 }, line, qty: 10.01, batch: 'B1', requestId: 'w1' })
    assert.equal(body.物料编号, code)
    assert.equal(body.原物料编号, 'C')
    assert.equal(body.物料批次, 'B1')
    assert.equal(body.本次锅次, 2)
    assert.equal(body.计划用量, 10)
    for (let i = 0; i < 2; i++) {
      assert.equal(applyConfirm(rows, { code, original, qty: 10.01, batch: 'B1', total: 10.01 }).ok, true)
    }
    assert.equal(rows[2].实投, 10.01)
    assert.equal(rows[2].实投物料编号, code)
    assert.equal(rows[2].编码, 'C')
    assert.equal(applyConfirm(rows, { code: code === 'C' ? 'E' : 'C', original, qty: 1 }).reason, 'material')
    assert.deepEqual(mixProgress(rows), { ok: true, total: 4, done: 4, missing: [] })
  }
})

test('多目标扫码先选原料，保留扫码原串；如实物本身在清单上则优先匹配', () => {
  const rows = recipe()
  const raw = 'F|20261216|12'
  rows[1].可替代料 = rows[2].可替代料
  rows[1].实投 = 0
  const { pending } = substitutionScan(rows, 'F', raw)
  assert.deepEqual(pending.targets.map(r => r.编码), ['B', 'C'])
  const scan = parseBarcode(pending.raw)
  assert.equal(scan.batch, '20261216')
  assert.equal(scan.qty, 12)
  assert.equal(substitutionScan(rows, scan.code, pending.raw, 'C').original, 'C')
  rows[1].实投物料编号 = 'E'
  assert.equal(substitutionScan(rows, 'F', raw).original, 'C')
  rows.push({ 编码: 'F' })
  assert.equal(substitutionScan(rows, 'F', raw, 'C').original, 'F')
  assert.equal(substitutionScan(rows, 'X', 'X').original, undefined)
})

test('仓库按需求显示剩余，实发批次按实际编码提交，失效后可按原料撤回暂存', () => {
  const doc = { id: 38, revision: 'v3', 领料类型: '混料' }
  const row = { 编码: 'C', BOM用量: 12, 已提交数量: 8, 数量: 4, 实际物料编号: 'F' }
  assert.equal(remainingPick(row), 4)
  assert.equal(issueDraft([row]).count, 1)
  const batches = [{ 批号: 'F01', 仓库: 'R', 数量: 4 }]
  const body = issueDraftPayload(doc, 'F', 'C', 4, batches)
  assert.deepEqual(body, { id: 38, revision: 'v3', side: 'pick', code: 'F', 原物料编号: 'C', qty: 4, batches })
  assert.deepEqual(issueDraftPayload(doc, 'F', 'C', 0, batches), { ...body, code: 'C', qty: 0, batches: [] })
  const assembly = issueDraftPayload({ ...doc, 领料类型: '组装' }, 'C', 'C', 4, batches)
  assert.ok(!('原物料编号' in assembly))
})

test('同一替代料同仓同批按出库行退料，两条原料不会串行', () => {
  const rows = toReturnRows(['B', 'C'].map((原物料编号, i) => ({
    原物料编号, 编码: 'F', 数量: 4, 仓库: 'R', 批号: 'B1', 领料单号: 'LL1', 来源行id: 10 + i,
  })))
  assert.equal(rows[1].原物料编号, 'C')
  applyReturn(rows, { code: 'F', qty: 2, sources: new Set([returnSourceKey(rows[1])]) })
  assert.deepEqual(rows.map(r => r.本次退), [0, 2])
  assert.equal(returnProgress(rows).items[0].来源行id, '11')
  assert.equal(returnProgress(rows).items[0].code, 'F')
})

test('历史、纸面和追溯保留需求与实物，按实际批次反查，原料直投不附加原料提示', () => {
  const item = { 物料编号: 'F', 物料名: 'F12', 物料批次: 'B1', 原物料编号: 'C', 原物料名称: 'C10' }
  const data = { 明细: [item, { 物料编号: 'A', 物料名: 'A1', 原物料编号: 'A' }] }
  assert.equal(toSavedRows(data.明细)[0].原物料编号, 'C')
  const label = key => en.biz[key]
  const paper = buildMixSlipPayload({ data, label })
  const screen = toSheetView(data, label)
  assert.equal(paper.明细[0].物料名, 'F12 (Original material code C)')
  assert.equal(screen.rows[0].values[1], paper.明细[0].物料名)
  assert.equal(paper.明细[1].物料名, 'A1')
  assert.equal(item.物料名, 'F12')
  assert.equal(screen.columns.length, 17)
  for (const key of ['混料记录', '领料数据']) {
    assert.ok(traceSections.find(s => s.key === key).fields.includes('原物料编号'))
  }
  assert.ok(matchesRecord(item, { key: 'F|B1', material: 'F', batch: 'B1' }))
  assert.ok(!matchesRecord(item, { key: 'C|B1', material: 'C', batch: 'B1' }))
})

test('禁用和换料提示保留原始编码，未识别的后台消息原样返回', () => {
  for (const locale of [en, ja]) {
    const label = key => locale.biz[key]
    for (const input of [
      '当前产品 P-9 不允许使用物料 F-1 替代 C-2',
      '当前产品 P-9 不允许使用物料 F-1，请核对清单和替代规则',
      '本锅 C-2 已称 F-1，换料前请撤回该行全部称量',
      '本轮已有暂存，换料请先清零 F-1',
    ]) {
      const message = substitutionError(input, label)
      assert.notEqual(message, input)
      assert.ok(message.includes('F-1') && !message.includes('undefined'))
      if (input.includes('C-2')) assert.ok(message.includes('C-2'))
    }
    assert.equal(substitutionError('TEST', label), 'TEST')
  }
})

test('替代提示及扫码选择组件可编译，英文和日文词条齐全', () => {
  for (const file of ['SubstitutionInfo', 'SubstitutionTargets']) {
    const source = readFileSync(new URL('../views/mobile/' + file + '.vue', import.meta.url), 'utf8')
    const { descriptor, errors } = parse(source, { filename: file + '.vue' })
    assert.deepEqual(errors, [])
    assert.ok(compileScript(descriptor, { id: file, inlineTemplate: true }).content)
    for (const [, key] of source.matchAll(/tt\('([^']+)'\)/g)) {
      assert.ok(en.biz[key] && ja.biz[key], key)
    }
  }
})
