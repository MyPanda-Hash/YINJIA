/**
 * qcNgRatio.test.js —— 不合格品处理单(制程 QC_BHC / 成品 QC_BHCP)两项需求的回归钉子
 *
 * 【用户原话(2026-12-03,截图为纸面第 2 行红框)】
 *   「不合格数量需要小于等于生产量需要实现校验。不合格品比例自动计算。
 *     修改当前的不合格处理(制程)和不合格处理(成品)的这两个问题。」
 *
 * 【钉住的东西】
 *   ① 纯函数 qcNgRatio.js:比例 = 数量 ÷ 生产量 × 100%(保留一位小数、去尾零),
 *      「生产量没填 / 填 0 / 数量为 0 / 数量超限」四种边界的判据与人话提示;
 *   ② 纸面配置:两张单的「不合格品数量」带 checkMax=生产量、「不合格品比例」带 calc 派生
 *      (QC_BHCP 展开继承 QC_BHC ⇒ 一处配置两张单一起生效);
 *   ③ DocSheet:派生格渲染 + 描红(两套 pairs 模板都要有,照「改版式两处同步」的约定);
 *      比例格**不再**走 el-input(用户口径:自动计算,不手填);
 *   ④ PanelxList:保存/提交审批前拦(含「保存为草稿」——数量矛盾不是"填了一半");
 *   ⑤ ButtonService:同一公式重算 + 同一校验(绕过界面直调接口也写不进超限/手填比例);
 *   ⑥ 前后端格式一致(后端 Math.round(ng / prod * 1000.0) / 10.0),否则保存后纸面数字会跳;
 *   ⑦ 新增 UI 文案走 tt() 且 en.js 有词条(AGENTS §2.1 多语言硬约束)。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ngRatioText, ngQtyIssue, ngQtyIssueText, parseQty, qtyText } from './qcNgRatio.js'
import { qcSheetCfgs } from './docSheetConfigs.js'

const VUE = readFileSync(new URL('./DocSheet.vue', import.meta.url), 'utf8')
const LIST = readFileSync(new URL('./PanelxList.vue', import.meta.url), 'utf8')
const BTN = readFileSync(new URL('../../../../backend/src/main/java/com/yinjia/mes/service/ButtonService.java', import.meta.url), 'utf8')
const EN = readFileSync(new URL('../../i18n/locales/en.js', import.meta.url), 'utf8')

const BH = ['QC_BHC', 'QC_BHCP']
const headerCells = (code) => (qcSheetCfgs[code].rows || []).flatMap((r) => r.cells || [])
const cellOf = (code, key) => headerCells(code).find((c) => c.key === key)

test('① 比例公式:数量 ÷ 生产量 × 100%,保留一位小数、去尾零(与后端同口径)', () => {
  assert.equal(ngRatioText(100, 12.5), '12.5%')
  assert.equal(ngRatioText(3, 1), '33.3%')          // 33.333… → 33.3
  assert.equal(ngRatioText(100, 33), '33%')          // 33.0 → 33(去尾零)
  assert.equal(ngRatioText(100, 0), '0%')            // 明确填 0 ⇒ 显示 0%
  assert.equal(ngRatioText(0, 5), '')                // 生产量 0 ⇒ 不算(不凭空造比例)
  assert.equal(ngRatioText('', 5), '')               // 生产量没填 ⇒ 不算
  assert.equal(ngRatioText(100, ''), '')             // 数量没填 ⇒ 不算(不是"0%")
  assert.equal(ngRatioText('1,000', '2.5'), '0.3%')  // 千分位/字符串都能解析
})

test('① 校验:不合格品数量 ≤ 生产量,空/0 放行,生产量没填单独提示', () => {
  assert.equal(ngQtyIssue(100, 100), null, '相等放行')
  assert.equal(ngQtyIssue(100, 99.9999), null)
  assert.equal(ngQtyIssue(100, 0), null, '数量 0 不存在超过')
  assert.equal(ngQtyIssue(100, ''), null, '数量没填放行')
  assert.deepEqual(ngQtyIssue(100, 120), { code: 'over', ng: 120, prod: 100 })
  assert.deepEqual(ngQtyIssue('', 5), { code: 'no-prod' }, '填了数量却没生产量 ⇒ 先补生产量')
  assert.deepEqual(ngQtyIssue(0, 5), { code: 'no-prod' })
  // 提示语带具体数字,用户一眼能改
  assert.equal(ngQtyIssueText(ngQtyIssue(100, 120)), '不合格品数量（120）不能大于生产量（100），请核对后再保存')
  assert.equal(ngQtyIssueText(ngQtyIssue('', 5)), '请先填写生产量（不合格品数量不能大于生产量）')
  assert.equal(ngQtyIssueText(null), '')
  // 工具函数边界
  assert.equal(parseQty(' 12.50 '), 12.5)
  assert.equal(parseQty('abc'), null)
  assert.equal(qtyText(120.0), '120')
})

test('② 纸面配置:两张单的数量格带上限、比例格带派生公式(QC_BHCP 继承 QC_BHC)', () => {
  for (const code of BH) {
    const ng = cellOf(code, '不合格品数量')
    const ratio = cellOf(code, '不合格品比例')
    assert.ok(ng, `${code} 纸面缺「不合格品数量」格`)
    assert.ok(ratio, `${code} 纸面缺「不合格品比例」格`)
    assert.equal(ng.checkMax, '生产量', `${code}「不合格品数量」必须声明上限格=生产量`)
    assert.deepEqual(ratio.calc, { num: '不合格品数量', den: '生产量' }, `${code}「不合格品比例」必须是派生格`)
    assert.equal(ratio.kind, undefined, '派生格不再需要输入控件类型')
    // 「生产量」本身必须还是可填的(否则分母永远空)
    const prod = cellOf(code, '生产量')
    assert.ok(prod && !prod.calc && !prod.checkMax, `${code}「生产量」仍是普通填写格`)
  }
})

test('③ DocSheet:派生格显示 + 超限描红/失焦提示,两套 pairs 模板都接上,比例格不再给输入框', () => {
  assert.match(VUE, /import \{ ngRatioText, ngQtyIssue, ngQtyIssueText \} from '\.\/qcNgRatio\.js'/,
    'DocSheet 必须复用同一份纯函数')
  assert.match(VUE, /function calcCellText\(c\)/, '派生格取值函数')
  assert.match(VUE, /function cellMaxProblem\(c\)/, '上限格校验函数')
  assert.match(VUE, /function onQtyCellChange\(c\)[\s\S]*?ElMessage\.warning\(msg\)/, '失焦时提示一次')
  assert.equal((VUE.match(/v-else-if="c\.calc"/g) || []).length, 2,
    '两套 pairs 模板(含 vcell 竖列那套)都要渲染派生格 —— 改版式时两处同步')
  assert.equal((VUE.match(/'q-cell-bad': !!cellMaxProblem\(c\)/g) || []).length, 2,
    '两套模板的数量格都要描红')
  // 比例格:派生分支必须挂在**取值控件链**里、排在参照分支之前(el-input 是链尾的 v-else-if),
  // 这样声明了 calc 的格子永远走派生显示,不会掉到输入框里变成可手填。
  const calcIdx = VUE.indexOf('v-else-if="c.calc"')
  const refIdx = VUE.indexOf('v-else-if="editable && isRefKey(c.key)"')
  assert.ok(calcIdx > 0 && refIdx > calcIdx, '派生分支要在取值控件链里(参照分支之前),比例格不给输入框')
  assert.match(VUE, /按 不合格品数量 ÷ 生产量 自动计算/, 'tooltip 说明这是自动算的')
  // 派生格是数值格,不挂 .q-ro(挂了会被长文本的 pre-wrap 拆成「12」+「%」两行):
  // 断言它有自己的 .q-calc 规则且模板里 class 只有 q-calc。
  assert.match(VUE, /\.approval-sheet \.q-calc \{/, '派生格样式(数值格口径:nowrap,不走 .q-ro 换行)')
  assert.equal((VUE.match(/v-else-if="c\.calc" class="q-calc"/g) || []).length, 2,
    '派生格不得挂 .q-ro(会被长文本换行口径拆行)')
  assert.match(VUE, /\.q-cell-bad /, '超限描红样式')
})

test('④ PanelxList:保存/提交审批前拦(含保存为草稿),只对两张不合格处理单生效', () => {
  assert.match(LIST, /import \{ ngQtyIssue, ngQtyIssueText \} from '\.\/qcNgRatio\.js'/)
  assert.match(LIST, /String\(panelCode\.value\) === 'QC_BHC' \|\| String\(panelCode\.value\) === 'QC_BHCP'/,
    '只拦这两张单,其它面板口径不动')
  assert.match(LIST, /const ngQtyProblem = ngQtyPanel[\s\S]*?ElMessage\.warning\(pre \+ ngQtyProblem\)[\s\S]*?return false/,
    '数量矛盾直接拦下(提示带具体数字)')
  // 拦截位置必须在 skipValidation 分支之前 —— 「保存为草稿」也要拦
  const guardIdx = LIST.indexOf('const ngQtyProblem = ngQtyPanel')
  const skipIdx = LIST.indexOf("const validation = (skipValidation || narrowDeptFill) ? '' : validateInlineDraft()")
  assert.ok(guardIdx > 0 && skipIdx > guardIdx, '拦截必须在「保存为草稿豁免必填」之前,草稿也拦数量矛盾')
})

test('⑤ 后端:同一公式重算 + 同一校验,绕过界面也写不进超限数量/手填比例', () => {
  assert.match(BTN, /private static final java\.util\.Set<String> QC_BH_PANELS = java\.util\.Set\.of\("QC_BHC", "QC_BHCP"\)/)
  assert.match(BTN, /if \(QC_BH_PANELS\.contains\(def\.code\(\)\)\) normalizeQcBhQtyRatio\(head, markSaved\);/,
    'saveDoc 必须调用(传 markSaved:自动建草稿不拦"生产量没填")')
  assert.match(BTN, /private void normalizeQcBhQtyRatio\(Map<String, Object> head, boolean markSaved\)/)
  assert.match(BTN, /head\.put\("不合格品比例", trimZero\(Math\.round\(ng \/ prod \* 1000\.0\) \/ 10\.0\) \+ "%"\)/,
    '后端公式必须与前端一致(保留一位小数、去尾零)')
  assert.match(BTN, /不合格品数量（" \+ trimZero\(ng\) \+ "）不能大于生产量（"/, '超限拒绝,提示与前端同款')
  assert.match(BTN, /请先填写生产量（不合格品数量不能大于生产量）/, '生产量没填时拒绝')
  assert.match(BTN, /private static Double quantityOrNull\(Object v\)/, '区分"没填"与 0 的数量解析')
})

test('⑥ 多语言:新增提示语走 tt(),en.js 有词条', () => {
  for (const key of [
    '不合格品数量（{n}）不能大于生产量（{p}），请核对后再保存',
    '请先填写生产量（不合格品数量不能大于生产量）',
    '按 不合格品数量 ÷ 生产量 自动计算',
  ]) {
    assert.ok(EN.includes(`'${key}'`), `en.js 缺词条:${key}`)
  }
})
