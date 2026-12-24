import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileScript, parse } from 'vue/compiler-sfc'
import { reportScan, reportSelection } from './mobileReportScan.js'
import { reportLimitsEn, reportLimitsJa } from '../../i18n/reportLimits.js'

const first = '062|20261224-01'
const next = '062|20261224-02'
function context(frameQr) {
  return {
    工单: { 工单号: 'GD-1', 工单行号: 3, 物料编码: '062', 批号: '原工单批次', 当前工序: '成型' },
    工序台账: ['成型', '切炭'].map(工序 => ({ 工序, 计划数量: 100, 剩余可报: 80 })),
    报工记录: [],
    ...(frameQr ? { 框标码: frameQr, 碳棒批次: frameQr.split('|')[1], 配料批次号: 'PL01' } : {}),
  }
}

test('扫码先辨认框标，保留前导零；普通工单、行码和旧竖线码仍可用', () => {
  assert.deepEqual(reportScan(' ' + first + '\r'), { frameQr: first })
  assert.deepEqual(reportScan('GD-1'), { woNo: 'GD-1', line: 0 })
  for (const code of ['0@GD-1@1003', 'GD-1|1003', '0|GD-1|1003', '0|GD-1|1003|M|LL-01']) {
    assert.deepEqual(reportScan(code), { woNo: 'GD-1', line: 3 })
  }
  assert.equal(reportScan(''), null)
  assert.equal(reportSelection({ frameQr: first }, context(next)), null)
  assert.equal(reportSelection({ frameQr: first }, context()), null)
  assert.equal(reportSelection({ frameQr: first, woNo: 'GD-2' }, context(first)), null)
  assert.equal(reportSelection({ frameQr: first, line: 1 }, context(first)), null)
  assert.equal(reportSelection({ frameQr: '061|20261224-01' }, context('061|20261224-01')), null)
})

// 挂载真实 setup，替换浏览器、权限和网络，保留实际扫码、工序、提交与撤回逻辑。
async function setup() {
  const { descriptor } = parse(readFileSync(new URL('MobileReport.vue', import.meta.url), 'utf8'))
  compileScript(descriptor, { id: 'report', inlineTemplate: true })
  const src = compileScript(descriptor, { id: 'report' }).content
    .replace("from 'vue'", 'from ' + JSON.stringify(import.meta.resolve('vue')))
    .replace('onMounted(() => {', 'window.mount = (() => {')
    .replace('onBeforeUnmount(() => {', 'window.unmount = (() => {')
    .replace("import { ElMessage } from 'element-plus'", 'const ElMessage = {success() {}}; export const window = {}')
    .replace("import request from '@core/request'", 'export const request = {}')
    .replace("import { tt } from '@/i18n'", 'const tt = text => text')
    .replace("import { canDo } from '@/core/auth/panelAccess'", 'const canDo = () => true')
    .replace("import { useUserStore } from '@/stores/user'", 'const useUserStore = () => ({})')
    .replace("import { focusScanNow } from '@/business/scanFocus'", 'const focusScanNow = () => {}')
    .replace("import { forgetWithdrawnReport, reportRetry } from '@/business/workReportRetry'",
      'const forgetWithdrawnReport = () => {}, reportRetry = () => ({requestId:"retry",done(){}})')
    .replace("'@/business/reportCap'", JSON.stringify(import.meta.resolve('../../business/reportCap.js')))
    .replace(/'\.\/(mobileReport\w+)'/g, (_, file) => JSON.stringify(import.meta.resolve('./' + file + '.js')))
  const { default: page, request, window } = await import('data:text/javascript,' + encodeURIComponent(src))
  const state = page.setup({}, { expose() {} })
  const posts = []
  request.get = async (url, { params } = {}) => {
    if (url.endsWith('/today')) return { code: 200, data: [] }
    if (url.endsWith('/frameContext')) {
      assert.ok(params.frameQr)
      return { code: 200, data: context(params.frameQr) }
    }
    assert.deepEqual(params, { woNo: 'GD-1', line: 3 })
    return { code: 200, data: context() }
  }
  request.post = async (url, payload) => { posts.push(payload); return { code: 200 } }
  window.mount()
  return { state, request, posts, window }
}

test('原生扫框、手填两笔、刷新、换批和普通工单解除，均保持原工单批号', async () => {
  const { state: s, posts, window } = await setup()
  window.__yjScanResult(first, true)
  await Promise.resolve()
  assert.equal(s.selection.value.frameQr, first)
  s.pickOp(s.ops.value[1])
  for (const q of [2, 3]) {
    assert.equal(s.qty.value, 0)
    s.qty.value = q
    await s.submit()
    await s.refreshReports()
    assert.equal(s.pickedOp.value, '切炭')
  }
  s.woText.value = next
  s.qty.value = 5
  await s.submit()
  assert.equal(posts.length, 2, '尚未查询的新扫码内容不得提交到旧批次')
  await s.applyScan(next)
  assert.equal(s.qty.value, 0)
  s.qty.value = 4
  await s.submit()
  await s.applyScan('0@GD-1@1003')
  assert.equal(s.qty.value, 80)
  await s.submit()
  assert.deepEqual(posts.map(p => p.frameQr), [first, first, next, undefined])
  assert.equal('frameQr' in posts[3], false)
  assert.ok(posts.every(p => p.批次号 === '原工单批次' && p.工单行号 === 3))
})

test('撤回不同批次不改绑定；连续扫码、框标查询失败不串批或降级为普通报工', async () => {
  const { state: s, request } = await setup()
  await s.applyScan(first)
  for (const batch of ['20261224-02', '20261224-01']) {
    s.withdrawRow.value = { 工单号: 'GD-1', 工单行号: 3, 碳棒批次: batch, 工序: '切炭' }
    await s.withdraw()
    assert.equal(s.selection.value.frameQr, first)
    assert.equal(s.qty.value, 0)
  }
  let finish
  request.get = url => url.endsWith('/today') ? Promise.resolve({ code: 200, data: [] })
    : new Promise(resolve => { finish = resolve })
  const loading = s.applyScan(next)
  await s.applyScan('GD-1')
  assert.equal(s.canSubmit.value, false)
  finish({ code: 200, data: context(first) })
  await loading
  assert.equal(s.wo.value, null)
  assert.equal(s.selection.value, null)
  assert.match(s.errText.value, /灌料框标/)
})

test('后台超量刷新和失败重试不丢框标，手动刷新遇到失效码须停止提交', async () => {
  const { state: s, request } = await setup()
  await s.applyScan(first)
  s.qty.value = 3
  request.post = async () => { throw new Error('超出本道可报量:1') }
  request.get = async () => {
    const data = context(first)
    data.工序台账[0].剩余可报 = 1
    return { code: 200, data }
  }
  await s.submit()
  assert.equal(s.selection.value.frameQr, first)
  assert.equal(s.cap.value.visible, true)
  s.applyCapMax()
  assert.equal(s.qty.value, 1)
  assert.equal(s.canSubmit.value, true)
  request.get = async () => { throw new Error('请扫描有效的灌料框标') }
  await s.refreshReports()
  assert.equal(s.canSubmit.value, false)
  assert.equal(s.errText.value, '请扫描有效的灌料框标')
  await s.applyScan('')
  assert.equal(s.selection.value, null)
})

test('框标提示均含英语和日语译文', () => {
  const source = readFileSync(new URL('MobileReport.vue', import.meta.url), 'utf8')
  const labels = new Set(Array.from(source.matchAll(/'([^'\n]*(?:框标|扫码内容|本批|已绑定)[^'\n]*)'/g), m => m[1]))
  assert.ok(labels.size >= 10)
  for (const k of labels) assert.ok(reportLimitsEn[k] && reportLimitsJa[k], k)
})
