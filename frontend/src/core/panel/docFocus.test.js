// 外部 focus 深链、预览独立分页及跨页跳转回归。
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { docNoOf, findDocIndex, fetchPreviewTarget, generatedDocTarget, shouldRestoreAfterDocNo } from './docFocus.js'

const list = readFileSync(new URL('../views/PanelxList.vue', import.meta.url), 'utf8').replace(/\r\n/g, '\n')

/* ── ① 纯函数：单号键序与页码换算 ─────────────────────────────── */

test('docNoOf: list 行单号键序 = 编号 → 单据编号 → 锭号（空/非对象返回空串）', () => {
  // QueryService.loadDocs 对每张单都落 `doc.put("编号", no)`；其余键是历史面板的兜底
  assert.equal(docNoOf({ 编号: 'LXA-1', 单据编号: 'LXA-1' }), 'LXA-1')
  assert.equal(docNoOf({ 单据编号: 'LXA-2' }), 'LXA-2', '只有单据编号的面板(立项/产品信息表字段)也要认')
  assert.equal(docNoOf({ 锭号: 'D-3' }), 'D-3', '锭号面板的兜底键')
  // 产品信息表：行上有 单据编号 与 编号(=group_col) 同值；只有 编号 时也要能跳
  assert.equal(docNoOf({ 编号: 'PI-2026-10-0001', 产品编号: 'CB-1' }), 'PI-2026-10-0001')
  assert.equal(docNoOf({ 编号: '  LXA-4  ' }), 'LXA-4', '单号首尾空白要吃掉')
  assert.equal(docNoOf({}), '')
  assert.equal(docNoOf(null), '')
  assert.equal(docNoOf(undefined), '')
})

test('findDocIndex: 三种单号键都能命中；空单号/无匹配 = -1', () => {
  const rows = [
    { 编号: 'LXA-1' },
    { 单据编号: 'LXA-2' },
    { 锭号: 'D-3' },
    { 编号: 'PI-1', 产品编号: 'CB-1' },
  ]
  assert.equal(findDocIndex(rows, 'LXA-1'), 0)
  assert.equal(findDocIndex(rows, 'LXA-2'), 1)
  assert.equal(findDocIndex(rows, 'D-3'), 2)
  assert.equal(findDocIndex(rows, 'PI-1'), 3)
  assert.equal(findDocIndex(rows, '  PI-1  '), 3, 'URL 上的 focus 带空白也认')
  assert.equal(findDocIndex(rows, '不存在'), -1)
  assert.equal(findDocIndex(rows, ''), -1)
  assert.equal(findDocIndex(rows, null), -1)
  assert.equal(findDocIndex(null, 'LXA-1'), -1)
})

test('预览跨页跳转仅打开同面板的精确单号，目标已失效时不能误开相似单号', async () => {
  const request = async params => {
    assert.equal(params.panelCode, 'RD_INSP_PLAN')
    assert.equal(params.condition._exactDocNo, params.condition._docNo)
    return { list: [{ 编号: 'IP-2010' }, { 单据编号: 'IP-201' }] }
  }
  assert.equal((await fetchPreviewTarget(request, 'RD_INSP_PLAN', 'IP-201')).单据编号, 'IP-201')
  assert.equal(await fetchPreviewTarget(request, 'RD_INSP_PLAN', 'IP-20'), undefined)
})

test('shouldRestoreAfterDocNo: ?docNo= 定向取数 0 行 = 目标不可见/不存在，必须回退', () => {
  // 2026-11-20 报障补充：docNo 是「按单号定向打开」的深链，但目标如果在当前账号的可见范围外
  //   （别人的单 / 已作废 / 不存在 / 前后端版本不一致），列表过滤结果就是 0 行。
  //   旧写法停在 0/0 空白页，用户看到的仍然不是所点的那张单 ⇒ 必须清筛选、恢复列表并提示。
  assert.equal(shouldRestoreAfterDocNo('SPW-1', []), true, '有单号但 0 行 ⇒ 要回退')
  assert.equal(shouldRestoreAfterDocNo('  SPW-1  ', []), true, '空白要吃掉')
  assert.equal(shouldRestoreAfterDocNo('SPW-1', [{ 编号: 'SPW-1' }]), false, '取到了就不动')
  assert.equal(shouldRestoreAfterDocNo('SPW-1', [{ 编号: 'SPW-10' }]), true, '不能误开同前缀单据')
  assert.equal(shouldRestoreAfterDocNo('', []), false, '没单号 = 没发起定向取数，别误伤正常空列表')
  assert.equal(shouldRestoreAfterDocNo('   ', []), false)
  assert.equal(shouldRestoreAfterDocNo('SPW-1', null), false, '非数组按"没有结果集"处理，不误判')
  assert.equal(shouldRestoreAfterDocNo(null, []), false)
})

/* ── ② 接线：focus 消费的时序 ───────────────────────────────── */

/** 取一段源码：从 anchor 到下一个 endMarker（不含），找不到直接 FAIL */
function sliceBetween(src, anchor, endMarker) {
  const from = src.indexOf(anchor)
  assert.notEqual(from, -1, `找不到锚点：${anchor}`)
  const to = src.indexOf(endMarker, from + anchor.length)
  assert.notEqual(to, -1, `找不到结束锚点：${endMarker}`)
  return src.slice(from, to)
}

const consumeSrc = sliceBetween(list, 'async function consumeFocusQuery(', 'watch(')
const jumpSrc = sliceBetween(list, 'async function jumpToApprovalDoc(row) {', 'function previewSummaryFor(')

test('下游面板已在后台，按本次生成的单号跳转，不能默认取第一行', () => {
  const path = '/panelx/list/QC_SELF_INSP'
  assert.deepEqual(generatedDocTarget(path, ' I-2 '), { path, query: { docNo: 'I-2' } })
  assert.equal(generatedDocTarget(path, undefined), path)
})

test('watch(route.query.focus)：只有目标页签消费同 path 只改 query 的跳转', () => {
  assert.match(list, /watch\(\s*\(\) => isFrontPage\(\) \? route\.query\.focus : undefined,/, '缺前台页签的 ?focus= 监听')
  // 不是 immediate：首次挂载/外部深链那次仍交给 load()（watch 只接"已挂载后又来一个 focus"）
  const watchBlock = sliceBetween(list, 'watch(\n  () => isFrontPage() ? route.query.focus', 'watch(detailRefVisible')
  assert.ok(!/immediate:\s*true/.test(watchBlock), 'focus watch 不能 immediate（会与 onMounted 的首次 load 抢）')
  assert.match(watchBlock, /if \(loadedPanelCode !== String\(panelCode\.value\)\) return/,
    '切面板时（list 已被 panelCode watcher 清空）不许抢跑，深链交给那一趟 load 消费')
  assert.match(watchBlock, /consumeFocusQuery\(v\)/, 'watch 要把 focus 交给 consumeFocusQuery')
})

test('consumeFocusQuery：命中当前 list 只设 curIdx、不 load；未命中才 load 一次并摘 focus', () => {
  assert.match(consumeSrc, /const fi = findDocIndex\(list\.value, key\)/, '先按统一键序在当前 list 里找')
  assert.match(consumeSrc, /if \(fi >= 0\) \{ curIdx\.value = fi; return \}/, '命中即把 curIdx 设到目标下标并返回')
  assert.match(consumeSrc, /railStatusTab\.value = 'all'/, '被默认页签挡住时回退「全部」（与深链口径一致）')
  assert.match(consumeSrc, /setDocTarget\(key\)\s*await loadDocNoTarget\(\)/, '未命中时绕开旧查询条件按目标号取数')
  const loads = [...consumeSrc.matchAll(/await load(?:DocNoTarget)?\(/g)].length
  assert.equal(loads, 1, `focus 消费最多 load 一次（幂等，不重复取数）；实际 ${loads} 次`)
  assert.match(consumeSrc, /router\.replace\(\{ path: route\.path, query: \{ \.\.\.route\.query, focus: undefined, new: undefined \} \}\)/,
    '定位后必须 replace 摘掉 focus（否则后退回来又跳一次）')
  assert.match(list, /if \(focus && !docDeepPending\)/, '定向取数中不能再次消费 focus')
  assert.match(list, /if \(requestId !== listRequestId \|\| String\(panelCode\.value\) !== loadCode\) return/, '晚到的旧查询不能覆盖新选择')
})

test('jumpToApprovalDoc：按当前面板跳（产品信息表不能跑去立项申请）+ 保留离开守卫和独立分页', () => {
  assert.match(jumpSrc, /const no = docNoOf\(row\)/, '单号取值要按统一键序（单据编号/编号/锭号）')
  assert.match(jumpSrc, /await guardPageAction/)
  assert.match(jumpSrc, /fetchPreviewTarget\(engine.queryFormDataList, code, no\)/)
  assert.match(jumpSrc, /code !== panelCode.value/)
  const open = sliceBetween(list, 'function openApprovalPreview()', 'async function jumpToApprovalDoc')
  assert.doesNotMatch(open, /query.pageSize|curIdx.value|await load/)
  assert.ok(!/path:\s*['"`]\/panelx\/list\/RD_APPROVAL/.test(jumpSrc), '禁止写死 RD_APPROVAL（2026-11-19 报障原样回归）')
})

/* ── ③ 深链不被改坏 + ④ 产品信息表沿用同一函数 ─────────────── */

test('load() 里既有的 ?focus= 深链消费保持原样（外部带 focus 进入仍按原逻辑定位）', () => {
  assert.match(list, /const focus = isFrontPage\(\) \? route\.query\.focus : undefined/, '只处理前台页签的链接')
  assert.match(list, /const fi = findDocIndex\(list\.value, String\(focus\)\)/, '深链定位改用同一份键序（两处不打架）')
  // 默认页签挡住 ⇒ 回退「全部」只重取一次（既有 2026-11-11 口径）
  assert.match(list,
    /if \(fi < 0 && railStatusTabs\.value\.length && railStatusTab\.value !== 'all'\) \{\s*railStatusTab\.value = 'all'\s*query\.pageNo = 1\s*await load\(true\)/,
    '?focus= 深链的页签回退逻辑必须原样保留')
  assert.match(list, /loadedPanelCode = loadCode/, 'load 成功要把「当前 list 属于哪个面板」落账（focus 消费的时序闸门）')
})

test('全屏预览面板共用同一处跳转与 focus 消费（不按面板分叉）', () => {
  // 2026-11-20：全屏预览从"两个面板的白名单"改成规则（研发管理全部面板），
  // 跳转函数仍不许按面板分叉 —— 规则在 docPreview.isFullPreviewPanel 一处，
  // 这里钉住"没有退回白名单"与"用的是同一条规则"。
  assert.match(list, /const canFullPreview = computed\(\(\) => isFullPreviewPanel\(panelCode\.value\)\)/,
    '全屏判定必须走统一规则 isFullPreviewPanel（不要退回 RD_APPROVAL/RD_PROD_INFO 白名单）')
  assert.ok(!list.includes('FULL_PREVIEW_PANELS = new Set'),
    '白名单已改规则：不能再出现硬编码的 FULL_PREVIEW_PANELS 集合')
  assert.match(list, /const previewOwnerKey = computed\(\(\) => resolvePreviewOwnerKey\(/,
    '归属人字段必须按面板探测（不能写死"立项=申请立项人/其余=编辑人"）')
  assert.ok(!/panelCode\.value === 'RD_PROD_INFO'[\s\S]{0,200}jumpToApprovalDoc/.test(jumpSrc),
    'jumpToApprovalDoc 不能按面板分叉（修一处两处都生效）')
  // 预览浮层的列配置仍按面板登记（本次不动列/页签）
  assert.match(list, /RD_PROD_INFO: \[/, '产品信息表预览列配置不能被本次修复删掉')
})
