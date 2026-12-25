/**
 * qcSelfInsp.test.js — 「自制物料检验 → 检验数据记录（自制）」（QC_SELF_INSP_REC）前端口径的回归闸。
 *
 *   ① 采购自制报告复用来料报告，历史制程保留五行旧抬头。
 *   ② 数量校验 `validateSelfInspQty` 的规则(空值跳过 / 负数 / 合格>送检 / 合格+不合格>送检);
 *   ③ 菜单入口与来料、自制顺序见 business/qualityFieldReview.test.js;
 *   ④ 页面接线:`PanelxList` 按面板码复用同一份纸面并传 `variant`;`QcInspRecSheet` 有 self 分支
 *      (检验单和入库单链接 / 不合格品处理单跳 QC_BHZ / 打开即带入 / 三数量校验)。
 *   ⑤ 默认值(`docDefaults`)与 `SelfmadeEntry` 的 `?docNo=` 直达、`en.js` 新文案译名。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import {
  QC_INSP_REC_HEAD_ROWS,
  QC_SELF_INSP_REC_HEAD_ROWS,
  QC_PURCHASE_SELF_HEAD_ROWS,
  purchaseHeadValue,
  receiptNumbers,
} from './qcInspRecColumns.js'
import { SELF_INSP_QTY_MSG, qtyNum, validateSelfInspQty, selfInspQtyIssue, selfInspQtyIssueText } from './qcSelfInspQty.js'
import { applyDocDefaults, lockedPersonLabel } from '../panel/docDefaults.js'

const SHEET = readFileSync(new URL('../views/QcInspRecSheet.vue', import.meta.url), 'utf8')
const LIST = readFileSync(new URL('../views/PanelxList.vue', import.meta.url), 'utf8')
const SELFMADE = readFileSync(new URL('../../views/rd/SelfmadeEntry.vue', import.meta.url), 'utf8')
const EN = readFileSync(new URL('../../i18n/locales/en.js', import.meta.url), 'utf8')

/* ══════════════════ ① 抬头行集 ══════════════════ */

test('自制采购共用来料报告抬头，规格整行，检验日期可编辑，数量由检验单同步', () => {
  const rows = QC_PURCHASE_SELF_HEAD_ROWS
  const labels = table => table.map(row => row.map(cell => cell.label))
  assert.deepEqual(labels(rows), labels(QC_INSP_REC_HEAD_ROWS))
  assert.ok(!rows.flat().some(c => ['合格数量', '不合格数量'].includes(c.key)))
  assert.equal(rows[2][0].colspan, 3)
  assert.equal(rows[1][1].key, '送检数量')
  assert.deepEqual(rows.flat().filter(cell => !cell.locked).map(cell => cell.key), ['检验日期'])
  assert.equal(QC_INSP_REC_HEAD_ROWS[1][1].key, '来料数量')
  assert.equal(QC_INSP_REC_HEAD_ROWS[2][0].locked, undefined)
  const head = Object.freeze({ 送检数量: 12.5, 计量单位: 'kg', 合格数量: 0, 规格型号: '净水器 A-1' })
  assert.equal(purchaseHeadValue(head, '送检数量'), '12.5kg')
  assert.equal(purchaseHeadValue(head, '合格数量'), 0)
  assert.equal(purchaseHeadValue(head, '规格型号'), '净水器 A-1')
  assert.equal(purchaseHeadValue({ 计量单位: '件' }, '送检数量'), '')
  assert.equal(purchaseHeadValue({ 送检数量: 0, 计量单位: '件' }, '送检数量'), '0件')
})

test('同一批次多张入库单按独立单号跳转，去掉空号、重复号', () => {
  assert.deepEqual(receiptNumbers(' PI-1,PI-2，PI-1、 PI-3 '), ['PI-1', 'PI-2', 'PI-3'])
  assert.deepEqual(receiptNumbers(null), [])
})

test('历史制程报告保留批次信息，移除合格和不合格数量', () => {
  assert.equal(QC_SELF_INSP_REC_HEAD_ROWS.length, 4, '自制抬头 4 行')
  for (const row of QC_SELF_INSP_REC_HEAD_ROWS) {
    assert.equal(row.length, 2, '每行两对(标签|值)')
    for (const cell of row) {
      assert.ok(cell.label && cell.key, '每格都要有 label/key')
      assert.equal(cell.key, cell.label, 'yj_field 里 label == col_name ⇒ 数据键即中文标签')
    }
  }
  assert.deepEqual(QC_SELF_INSP_REC_HEAD_ROWS.flat().map((c) => c.label), [
    '物料名称', '主批次',
    '物料编码', '物料批次',
    '检验日期', '送检数量',
    '文件编码', '检验依据',
  ])
  // 锁定的三格:物料批次(由主批次联动带入)+ 文件编码/检验依据(从来料检验要求带入,不许手改)
  const byKey = new Map(QC_SELF_INSP_REC_HEAD_ROWS.flat().map((c) => [c.key, c]))
  for (const k of ['物料批次', '文件编码', '检验依据']) {
    assert.equal(byKey.get(k)?.locked, true, `${k} 必须 locked(只显示文本、不给输入框)`)
  }
  for (const k of ['物料名称', '主批次', '物料编码', '检验日期', '送检数量']) {
    assert.equal(byKey.get(k)?.locked, undefined, `${k} 要能填/能选,不要顺手全锁了`)
  }
  // 自制纸面没有来料概念
  const labels = QC_SELF_INSP_REC_HEAD_ROWS.flat().map((c) => c.label)
  for (const gone of ['来料日期', '来料数量', '来料检验单号']) {
    assert.ok(!labels.includes(gone), `自制抬头不该出现「${gone}」`)
  }
})

test('来料抬头 5 行(2026-12-08 加「规格型号」整宽一行)—— 自制仍是独立常量,不是改写原常量', () => {
  assert.equal(QC_INSP_REC_HEAD_ROWS.length, 5)
  assert.deepEqual(QC_INSP_REC_HEAD_ROWS.flat().map((c) => c.label), [
    '物料名称', '来料日期', '物料编码', '来料数量', '规格型号',
    '物料批次', '文件编码', '检验日期', '检验依据',
  ])
  // 历史制程报告沿用旧纸面
  assert.equal(QC_SELF_INSP_REC_HEAD_ROWS.length, 4)
  assert.ok(!QC_SELF_INSP_REC_HEAD_ROWS.flat().some((c) => c.key === '规格型号'))
  assert.notEqual(QC_SELF_INSP_REC_HEAD_ROWS, QC_INSP_REC_HEAD_ROWS)
  assert.notDeepEqual(QC_SELF_INSP_REC_HEAD_ROWS, QC_INSP_REC_HEAD_ROWS)
})

/* ══════════════════ ② 数量校验 ══════════════════ */

test('数量校验:空值跳过(标量/空串/null/非数字都不报错)', () => {
  assert.deepEqual(validateSelfInspQty({}), { ok: true, message: '' })
  assert.deepEqual(validateSelfInspQty(), { ok: true, message: '' })
  assert.equal(validateSelfInspQty({ send: '', pass: null, fail: undefined }).ok, true)
  assert.equal(validateSelfInspQty({ send: '  ', pass: '  ', fail: '  ' }).ok, true)
  // 非数字当没填(规则校验不背类型校验的锅,交给元数据/服务端)
  assert.equal(validateSelfInspQty({ send: 10, pass: 'abc' }).ok, true)
  // 没填送检数量 ⇒ 上界无从判断,不报错
  assert.equal(validateSelfInspQty({ pass: 999, fail: 999 }).ok, true)
  // qtyNum:空 → null,数字/数字串 → number
  assert.equal(qtyNum(undefined), null)
  assert.equal(qtyNum(''), null)
  assert.equal(qtyNum(' 12.5 '), 12.5)
  assert.equal(qtyNum(0), 0)
})

test('数量校验:合格 ≤ 送检、合格+不合格 ≤ 送检(边界值放行)', () => {
  assert.equal(validateSelfInspQty({ send: 100, pass: 60, fail: 40 }).ok, true)
  assert.equal(validateSelfInspQty({ send: 100, pass: 100, fail: 0 }).ok, true, '合格=送检、不合格=0 是合法边界')
  assert.equal(validateSelfInspQty({ send: 100, pass: 0, fail: 100 }).ok, true, '全部不合格也合法')
  // 字符串(纸面 el-input 给的是字符串)与小数
  assert.equal(validateSelfInspQty({ send: '100', pass: '99.9999', fail: '0' }).ok, true)
  // 空格子按 0 参与合计
  assert.equal(validateSelfInspQty({ send: 100, pass: 100 }).ok, true)
  assert.equal(validateSelfInspQty({ send: 100, fail: 100 }).ok, true)
})

test('数量校验:超送检 / 负数 报出对应文案(不改值,只给原因)', () => {
  const pass = validateSelfInspQty({ send: 100, pass: 101, fail: 0 })
  assert.equal(pass.ok, false)
  assert.equal(pass.message, SELF_INSP_QTY_MSG.PASS_GT_SEND)
  assert.equal(pass.message, '合格数量不能大于送检数量')

  const sum = validateSelfInspQty({ send: 100, pass: 60, fail: 41 })
  assert.equal(sum.ok, false)
  assert.equal(sum.message, SELF_INSP_QTY_MSG.SUM_GT_SEND)
  assert.equal(sum.message, '合格+不合格不能大于送检数量')
  // 合格没超、只是合计超 → 报合计那条,不报"合格>送检"
  assert.equal(validateSelfInspQty({ send: 10, pass: 5, fail: 6 }).message, SELF_INSP_QTY_MSG.SUM_GT_SEND)
  // 合格没填、不合格超送检 → 也按合计报
  assert.equal(validateSelfInspQty({ send: 10, fail: 11 }).message, SELF_INSP_QTY_MSG.SUM_GT_SEND)

  for (const q of [{ pass: -1 }, { fail: -0.5 }, { send: 10, pass: -1 }]) {
    const r = validateSelfInspQty(q)
    assert.equal(r.ok, false, `${JSON.stringify(q)} 应报错`)
    assert.equal(r.message, SELF_INSP_QTY_MSG.NEGATIVE)
    assert.equal(r.message, '数量不能为负数')
  }
  // 送检为 0 时:合格/不合格都必须为 0(否则合计超 0)
  assert.equal(validateSelfInspQty({ send: 0, pass: 0, fail: 0 }).ok, true)
  assert.equal(validateSelfInspQty({ send: 0, pass: 1 }).message, SELF_INSP_QTY_MSG.PASS_GT_SEND)
})

/* ══════════════════ ④ 页面接线 ══════════════════ */

test('PanelxList:两面板复用同一份纸面,按面板码传 variant', () => {
  assert.match(LIST, /v-else-if="panelCode === 'QC_INSP_REC' \|\| panelCode === 'QC_SELF_INSP_REC'"/,
    'QC_SELF_INSP_REC 必须复用 QcInspRecSheet(不复制组件)')
  assert.match(LIST, /:variant="panelCode === 'QC_SELF_INSP_REC' \? 'self' : 'incoming'"/,
    '按面板码传 self/incoming')
  // 自制记录也是文书式面板(否则掉进数据页分支,纸面根本不会渲染)
  const approvalDocAt = LIST.indexOf('const isApprovalDoc = computed')
  assert.ok(approvalDocAt > 0)
  assert.match(LIST.slice(approvalDocAt, approvalDocAt + 400), /'QC_SELF_INSP_REC'/,
    'isApprovalDoc 必须包含 QC_SELF_INSP_REC')
  // 审批通过是生成入库单/不合格品处理单的触发点 ⇒ 侧栏要有审批按钮
  const btnsAt = LIST.indexOf('const hasApprovalBtns = computed')
  assert.ok(btnsAt > 0)
  assert.match(LIST.slice(btnsAt, btnsAt + 800), /'QC_SELF_INSP_REC'/,
    'hasApprovalBtns 必须包含 QC_SELF_INSP_REC')
})

test('QcInspRecSheet:variant prop 默认 incoming,抬头行集走 computed headRows', () => {
  assert.match(SHEET, /variant: \{ type: String, default: 'incoming' \}/,
    'variant 必须可选且默认 incoming(来料调用方不用改)')
  assert.match(SHEET, /const isSelf = computed\(/, 'self 分支要有唯一判据')
  assert.match(SHEET, /import \{[^}]*QC_SELF_INSP_REC_HEAD_ROWS[^}]*QC_PURCHASE_SELF_HEAD_ROWS[^}]*\} from '@core\/qc\/qcInspRecColumns'/,
    '自制抬头必须来自 qcInspRecColumns 的唯一真源')
  assert.ok(SHEET.includes('if (!isSelf.value) return QC_INSP_REC_HEAD_ROWS'))
  assert.ok(SHEET.includes('return purchaseSelf.value ? QC_PURCHASE_SELF_HEAD_ROWS : QC_SELF_INSP_REC_HEAD_ROWS'))
  assert.ok(SHEET.includes('purchaseSelf ? purchaseHeadValue(head, cell.key)'))
  assert.ok(SHEET.includes('const purchaseSelf = computed(() => isSelf.value && !historicalSelf.value)'), '空白纸面也沿用来料版式')
  assert.ok(SHEET.includes('props.editable && !historicalSelf.value'))
  assert.ok(SHEET.includes('if (request !== carryRequest) return 0'))
  // 模板真的用 headRows(不再是硬编码来料那套)
  assert.match(SHEET, /v-for="\(pair, ri\) in headRows"/, '抬头渲染必须走 headRows')
  assert.ok(!/v-for="\(pair, ri\) in QC_INSP_REC_HEAD_ROWS"/.test(SHEET),
    '抬头不得再直接写死来料行集(否则自制会印出来料日期/来料数量)')
})

test('QcInspRecSheet:self 专属接线(链接/联动/带入/校验),来料分支保持原样', () => {
  // 标题右侧自制采购只打开 QC_INSP，历史制程号保留文本。
  assert.match(SHEET, /const srcNo = computed\(\(\) => String\(props\.head\?\.\['来源单号'\]/,
    '自制要读 来源单号')
  assert.ok(SHEET.includes("if (isSelf.value) return purchaseSelf.value ? srcNo.value : ''"))
  assert.ok(SHEET.includes("path: purchaseSelf.value ? SELF_PURCHASE_PATH : '/panelx/list/QC_INSP', query: { docNo: inspNo.value }"))
  assert.doesNotMatch(SHEET, /\/rd\/selfmadeEntry|\/QC_SELF_INSP\b/)
  assert.ok(SHEET.includes("receiptNumbers(props.head?.['入库单号'])"))
  assert.ok(SHEET.includes("purchaseSelf.value ? '/panelx/list/PURCHASE_IN' : '/panelx/list/FINISH_IN'"))
  assert.ok(SHEET.includes('class="qr-doclinks no-print"'))
  assert.ok(SHEET.includes('v-for="no in inboundNos"'))
  assert.ok(SHEET.includes('@click="gotoInbound(no)"'))

  // 不合格品处理单:自制跳 QC_BHZ,来料保持 QC_TC_IN
  assert.match(SHEET, /path: isSelf\.value \? '\/panelx\/list\/QC_BHZ' : '\/panelx\/list\/QC_TC_IN'/,
    '不合格品处理单按变体分流')
  assert.match(SHEET, /: '\/panelx\/list\/QC_INSP'/, '来料的 来料检验单 链接保持不动')

  // 主批次 → 物料批次联动
  assert.match(SHEET, /props\.head\?\.\['主批次'\]/, '要是 watch 主批次')
  assert.match(SHEET, /props\.head\['物料批次'\] = want/, '物料批次 = 主批次(空则清空)')

  // 打开即带入(silent 一次)+ 名称兜底
  assert.match(SHEET, /void carryFromReq\(\{ silent: true \}\)/, '打开即静默调用带入')
  assert.match(SHEET, /const nameKey = isSelf\.value \? materialName\.value : ''/,
    '自制支持名称兜底(编码查不到时用物料名称再查一次)')
  assert.match(SHEET, /const planByName = carryPlan\(rowsByName, nameKey, items\.value, extFields, tabs\)/,
    '名称兜底要按名称当物料编号再精确匹配一次')

  // 三数量校验:唯一真源 + 只在"刚变不合法"时补一声 toast(不再每敲一个字弹一条)
  assert.match(SHEET, /import \{ selfInspQtyIssue, selfInspQtyIssueText \} from '@core\/qc\/qcSelfInspQty'/,
    '数量校验必须用纯函数模块的唯一真源')
  assert.match(SHEET, /const qtyIssue = computed\(\(\) => \(isSelf\.value/, '纸面要算结构化违规')
  assert.match(SHEET, /ElMessage\.warning\(qtyIssueText\.value\)/, '校验失败用 ElMessage.warning 提示')
  const qtyAt = SHEET.indexOf('ElMessage.warning(qtyIssueText.value)')
  const seg = SHEET.slice(qtyAt, qtyAt + 200)
  assert.ok(!/props\.head\['合格数量'\]\s*=/.test(seg), '失败时**不许**静默改值')
  assert.ok(!/props\.head\['不合格数量'\]\s*=/.test(seg), '失败时**不许**静默改值')

  // 来料:原有四行抬头/带入/链接一字未动(现有 qcInspRecColumns / qcInspRecMaterial 测试也在守)
  assert.match(SHEET, /QC_INSP_REC_HEAD_ROWS,/, '来料抬头常量仍要 import(默认变体用它)')
  assert.match(SHEET, /function gotoInsp\(\)/, '来料检验单跳转保留')
})

/* ══════════════════ ⑤ 默认值 / 直达 / 多语言 ══════════════════ */

test('docDefaults:检验人默认留空(提交审批时按提交人回填) + 文件编码/检验依据/表单审核人/检验日期 默认值', () => {
  // 2026-12-15 用户口径「谁提交审核谁是检验人,默认留空」——两张检验报告都不再新增即预填
  assert.equal(lockedPersonLabel('QC_SELF_INSP_REC'), null, '检验人不再是锁定预填字段')
  assert.equal(lockedPersonLabel('QC_INSP_REC'), null, '来料同口径')
  const form = {}
  applyDocDefaults('QC_SELF_INSP_REC', form, { realName: '张三', userName: 'zs' }, { isNew: true, today: '2026-12-04' })
  assert.equal(form['文件编码'], 'YJ-QR-96')
  assert.equal(form['检验依据'], 'YJ-Q-30')
  assert.equal(form['表单审核人'], '冯敏')
  assert.equal(form['检验日期'], '2026-12-04', '检验日期 = 当天(仅空值时带出)')
  assert.equal(form['检验人'], undefined, '检验人默认留空,等提交审批由后端回填')
  // 已填值不被默认值抢回(打开既有单据不改当时的值)
  const old = { 文件编码: 'YJ-QR-01', 检验日期: '2026-11-30' }
  applyDocDefaults('QC_SELF_INSP_REC', old, { realName: '李四' }, { isNew: false, today: '2026-12-04' })
  assert.equal(old['文件编码'], 'YJ-QR-01')
  assert.equal(old['检验日期'], '2026-11-30')
  assert.equal(old['检验人'], undefined)
})

test('SelfmadeEntry:支持 ?docNo= 直接打开(无 docNo 仍是空白新单)', () => {
  assert.match(SELFMADE, /import \{ useRoute \} from 'vue-router'/, '要读路由 query')
  assert.match(SELFMADE, /const route = useRoute\(\)/)
  assert.match(SELFMADE, /const no = String\(route\.query\?\.docNo \|\| ''\)\.trim\(\)/,
    '读 query.docNo')
  assert.match(SELFMADE, /if \(no\) await load\(no\)/, '带 docNo 时直接 load 那张单')
  // 空白新单的既有口径保留
  assert.match(SELFMADE, /rows\.value = \[newRow\(\)\]/, '没有 docNo 时仍是空白新单')
})

test('en.js:自制记录的新文案都有 en 译名,且不重复登记既有键', () => {
  const need = {
    '检验数据记录（自制）': 'Inspection Data Record (In-house)',
    '制程记录': 'Process record',
    '跳转到该制程记录': 'Go to this process record',
    '跳转到该产成品入库单': 'Go to this finished-goods receipt',
    '数量不能为负数': 'Quantity cannot be negative',
    '合格数量不能大于送检数量': 'Passed qty cannot exceed the inspected qty',
    '合格+不合格不能大于送检数量': 'Passed + rejected qty cannot exceed the inspected qty',
    '主批次': 'Main batch',
    '点击填写': 'Click to fill',
    '点击填写数量': 'Click to enter quantity',
  }
  for (const [zh, en] of Object.entries(need)) {
    const hits = EN.split(`'${zh}':`).length - 1
    assert.equal(hits, 1, `en.js 里「${zh}」应恰好登记一次(实际 ${hits})`)
    assert.ok(EN.includes(`'${zh}': '${en}'`), `「${zh}」的 en 译名应为「${en}」`)
  }
  // 只读格的悬停说明也要有译名(英文界面下 hover 不能露出中文)
  for (const hint of [
    '跟随「主批次」自动带入（回填批次号），不在这里手填',
    '按「物料编码」从「来料检验要求」带入，不在这里手填',
    '该格由系统回填，不在这里手填',
  ]) {
    assert.equal(EN.split(`'${hint}':`).length - 1, 1, `只读格说明「${hint}」缺 en 译名`)
  }
  // 数量校验文案必须与纯函数模块同源(文案改了要两边一起改,否则界面显示英文键名)
  for (const msg of Object.values(SELF_INSP_QTY_MSG)) {
    assert.ok(EN.includes(`'${msg}':`), `数量校验文案「${msg}」缺 en 译名`)
  }
})

/* ══════════════════ ⑥ 抬头可填写性(2026-12-04「这些表格能不能填写」) ══════════════════ */

test('QcInspRecSheet:抬头可编辑格有"能填"的可见提示,只读格说清来源', () => {
  // 空格子与只读格长得一样 ⇒ 必须给占位符(数量格单独一句)
  assert.match(SHEET, /:placeholder="headPlaceholder\(cell\.key\)"/, '抬头可编辑格必须有占位提示')
  assert.match(SHEET, /function headPlaceholder\(key\)/, '占位提示函数要在')
  assert.match(SHEET, /tt\('点击填写数量'\)/, '数量格占位文案')
  // 整格可点:点在格子边缘(输入框只有 22px 高)也要能聚焦
  assert.match(SHEET, /'qr-cell-edit': editable && !cell\.locked/, '可编辑格要挂 qr-cell-edit')
  assert.match(SHEET, /@click="focusHeadCell"/, '整格点击要聚焦输入框')
  assert.match(SHEET, /function focusHeadCell\(ev\)/, 'focusHeadCell 要在')
  assert.match(SHEET, /if \(input\) \{ input\.focus\(\); return \}/, '点空白处要把焦点送进 input')
  // 悬停/聚焦要有底色与内描边(无边框纸面上只能靠这个区分)
  assert.match(SHEET, /\.qr-value\.qr-cell-edit:hover \{/, '悬停样式')
  assert.match(SHEET, /\.qr-value\.qr-cell-edit:focus-within \{/, '聚焦样式')
  // 只读格(物料批次/文件编码/检验依据)悬停要解释来源,别被当成"输入框丢了"
  assert.match(SHEET, /:title="cell\.locked \? lockHint\(cell\.key\) : \(qtyCellError\(cell\.key\) \? qtyIssueText : ''\)"/,
    '只读格要挂来源说明(可填格挂数量违规说明)')
  assert.match(SHEET, /function lockHint\(key\)/)
  assert.match(SHEET, /跟随「主批次」自动带入/, '物料批次说明')
  assert.match(SHEET, /从「来料检验要求」带入/, '文件编码/检验依据说明')
  // 抬头必填格要有 ★(原来只有表体/表尾有)
  assert.match(SHEET, /<span v-if="isRequired\(cell\.key\)" class="qr-req"/, '抬头必填格标 ★')
})

/* ══════════════════ ⑦ 三数量强制校验(2026-12-04「要强制校验而不是单独一个提示」) ══════════════════ */

test('三数量:结构化违规带 code / 描红格 / 具体数字提示', () => {
  // 合法:不报(含空格子、空格子按 0 参与合计)
  assert.equal(selfInspQtyIssue({ send: 100, pass: 90, fail: 10 }), null)
  assert.equal(selfInspQtyIssue({ send: 100, pass: 100 }), null)
  assert.equal(selfInspQtyIssue({ pass: 999, fail: 999 }), null, '送检没填 ⇒ 上界无从判断')

  const pass = selfInspQtyIssue({ send: 100, pass: 101, fail: 0 })
  assert.equal(pass.code, 'PASS_GT_SEND')
  assert.deepEqual([...pass.fields], ['合格数量', '送检数量'], '合格>送检 描红 合格+送检')

  const sum = selfInspQtyIssue({ send: 1, pass: 1, fail: 111 })
  assert.equal(sum.code, 'SUM_GT_SEND')
  assert.deepEqual([...sum.fields], ['合格数量', '不合格数量', '送检数量'], '合计超送检 三格都描红')

  assert.equal(selfInspQtyIssue({ pass: -1 }).code, 'NEGATIVE_PASS')
  assert.deepEqual([...selfInspQtyIssue({ fail: -0.5 }).fields], ['不合格数量'])

  // 提示语必须带具体数字(用户不用自己算),与后端 ButtonService 的文案同观感
  assert.equal(selfInspQtyIssueText(sum),
    '合格+不合格不能大于送检数量（合格 1 + 不合格 111 > 送检 1），请核对后再保存')
  assert.equal(selfInspQtyIssueText(pass),
    '合格数量不能大于送检数量（合格 101 > 送检 100），请核对后再保存')
  assert.equal(selfInspQtyIssueText(null), '')
  // 空格子按 0 显示,不出现 "undefined"
  assert.ok(!selfInspQtyIssueText(selfInspQtyIssue({ send: 10, fail: 11 })).includes('undefined'))
})

test('纸面 + 保存闸门都接了同一套强制校验', () => {
  // 纸面:描红 + 常驻红字(不是只弹 toast)
  assert.match(SHEET, /'qr-cell-error': qtyCellError\(cell\.key\)/, '违规格要描红')
  assert.match(SHEET, /class="qr-qty-err no-print"/, '抬头下方要有常驻红字')
  assert.match(SHEET, /function qtyCellError\(key\)/)
  assert.match(SHEET, /\.qr-value\.qr-cell-error \{/, '描红样式要在')
  // 保存闸门:PanelxList 在 skipValidation 之前硬拦(保存与保存为草稿都拦)
  assert.match(LIST, /import \{ selfInspQtyIssue, selfInspQtyIssueText \} from '@core\/qc\/qcSelfInspQty'/,
    'PanelxList 必须用同一份纯函数')
  const gateAt = LIST.indexOf('const qtyIssue = selfInspQtyIssue({')
  assert.ok(gateAt > 0, 'PanelxList 要有 QC_SELF_INSP_REC 的数量闸门')
  const gate = LIST.slice(gateAt - 900, gateAt + 700)
  assert.match(gate, /selfInspQtyIssue\(\{/, '闸门要调 selfInspQtyIssue')
  assert.match(gate, /ElMessage\.error\(pre \+ selfInspQtyIssueText\(qtyIssue, tt\)\)/, '拦下要有可读原因')
  assert.match(gate, /return false/, '拦下要 return false(不落库)')
  // 必须在 skipValidation 之前 ⇒ 位置早于 validateInlineDraft
  const skipAt = LIST.indexOf('const validation = (skipValidation || narrowDeptFill)')
  assert.ok(gateAt < skipAt, '数量闸门必须在必填校验/草稿跳过的判断之前(草稿同样拦)')
})

