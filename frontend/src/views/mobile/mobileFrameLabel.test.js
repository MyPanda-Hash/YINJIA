import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse } from 'vue/compiler-sfc'
import { computed, h, nextTick, ref } from 'vue'
import { validFrameCount } from '../../business/frameLabel.js'

const bag = (混料单号, 袋号, 半成品件id) => ({ 混料单号, 袋号, 半成品件id, 配料批次号: 'same-batch' })
const first = bag('PL1', 1, 1), second = bag('PL1', 2, 2), other = bag('PL2', 1, 3)

// 运行页面实际的扫码、选锅与打印逻辑。替换弹窗和联网，记录每次确认对应的两个编号。
function setup(previous, candidates, answers = []) {
  const { descriptor } = parse(readFileSync(new URL('MobileFrameLabel.vue', import.meta.url), 'utf8'))
  const prompts = [], prints = [], sent = []
  const scan = { 上次混料单号: previous, 候选: candidates, 生产日期: '2001-01-01' }
  const request = {
    get: async () => ({ code: 200, data: [] }),
    async post(url, body) {
      if (url.endsWith('/scan')) return { code: 200, data: scan }
      if (url.endsWith('/print')) {
        prints.push(body)
        if (request.conflict) {
          const data = request.conflict
          request.conflict = null
          return { code: 409, data }
        }
      }
      return { code: 200, data: { 单据编号: 'FL1', 张数: 1 } }
    },
  }
  const deps = {
    request, computed, ref, nextTick, h, validFrameCount, onMounted() {},
    tt: s => s, canDo: () => true, useUserStore: () => ({}), hasNativeScan: () => true,
    useLabelPaper: () => ref('75x100'), qrDataUrl: () => 'img', frameLabels: () => [{}],
    sendLabels(doc) { sent.push(doc); return { ok: true } },
    ElMessageBox: { async confirm(message) {
      prompts.push(message.children.map(row => row.children[1].children))
      if (!answers.shift()) throw 'cancel'
    } },
  }
  const src = descriptor.scriptSetup.content.replace(/^import .*$/gm, '')
  const page = Function(...Object.keys(deps), src +
    '\nreturn {orders,line,qr,piece,lookupMix,selectPiece,submit}')(...Object.values(deps))
  page.orders.value = [{ 工单号: 'GD1', 工单行号: 1 }]
  page.line.value = 1
  page.qr.value = 'P|batch|1'
  return { page, scan, request, prompts, prints, sent }
}

test('首次打印与同一混料号换袋免确认，旧确认不随下一次扫码沿用', async () => {
  const { page, scan, prompts, prints } = setup('', [first], [true])
  await page.lookupMix()
  assert.equal(page.piece.value.半成品件id, 1)
  assert.deepEqual(prompts, [])
  scan.上次混料单号 = 'PL1'
  scan.候选 = [other]
  await page.lookupMix()
  assert.equal(page.piece.value.半成品件id, 3)
  scan.候选 = [second]
  await page.lookupMix()
  await page.submit()
  assert.deepEqual(prompts, [['PL1', 'PL2']])
  assert.equal(prints[0].半成品件id, 2)
  assert.equal(prints[0].已确认上次混料单号, undefined)
})

test('配料批次相同但换锅也要提示，取消不能打印，确认后仍需点打印', async () => {
  const { page, prompts, prints, sent } = setup('PL1', [other], [false, true])
  await page.lookupMix()
  await page.submit()
  assert.equal(page.qr.value, '')
  assert.equal(page.line.value, 1)
  page.qr.value = 'P|batch|1'
  await page.lookupMix()
  assert.deepEqual(prompts, [['PL1', 'PL2'], ['PL1', 'PL2']])
  assert.equal(prints.length, 0)
  await page.submit()
  assert.equal(prints[0].已确认上次混料单号, 'PL1')
  assert.equal(prints[0].已确认本次混料单号, 'PL2')
  assert.equal(sent.length, 1)
})

test('旧码多锅在选锅时确认，取消不能误用之前的选择，补打不受影响', async () => {
  const { page, prompts, prints, sent } = setup('PL1', [first, other])
  await page.lookupMix()
  await page.selectPiece(1)
  assert.equal(prompts.length, 0)
  await page.selectPiece(3)
  assert.equal(page.piece.value, undefined)
  await page.submit()
  await page.submit({ 单据编号: 'FL1' })
  assert.deepEqual(prompts, [['PL1', 'PL2']])
  assert.equal(prints.length, 0)
  assert.equal(sent.length, 1)
})

test('打印前其他工位更换混料编号，取消不出纸，确认只重试原请求一次', async () => {
  for (const accept of [false, true]) {
    const { page, request, prompts, prints, sent } = setup('PL1', [other], [true, accept])
    await page.lookupMix()
    request.conflict = { 上次混料单号: 'PL3', 本次混料单号: 'PL2' }
    await page.submit()
    assert.deepEqual(prompts, [['PL1', 'PL2'], ['PL3', 'PL2']])
    assert.equal(sent.length, Number(accept))
    assert.equal(prints.length, accept ? 2 : 1)
    if (accept) assert.deepEqual(prints[1], { ...prints[0], 已确认上次混料单号: 'PL3' })
    else assert.equal(page.piece.value, undefined)
  }
})
