/**
 * mergeGenerate.test.js —— 「合单生单」的钉子(2026-11-13 建立,2026-11-24 按选单改版重钉)
 *
 * 【用户原话·初版(2026-11-13)】
 *   「采购订单新增一个合单生单在生单按钮下面,可以选择同一供应商的单据,进行合单,合成一张送料暂收单。
 *    并且要注意后面的逻辑(对应的行号有的是对应采购订单行号,是合单前的行号。有些对应行号的送料暂收后
 *    的行号是送料暂收的行号,是合单后的行号)」
 *
 * 【用户原话·改版(2026-11-24,本次)】
 *   「和单生单添加一个弹窗选择,不再是勾选了,而是点击合单生单弹出一个窗口,这个窗口可以选择单据,
 *    选择单据后,加入到现在的合单生单页面。然后又删除按钮,可以删除掉不需要单据的明细。也可以重新添加,
 *    在合单生单页面多一个选择单据的按钮,选择后单据明细会添加进来,已经有的明细就只补没有的就行。
 *    参考金蝶erp选单的设计逻辑。」
 *
 * 【要钉住的六件事】(少一处就会出"合单后溯源断链"或"选单进不去/加重复行"):
 *   ① 入口:只有**采购订单**的「生单 ▼」多出「合单生单」,点了先弹**选单窗口**(不再靠左栏勾选);
 *   ② 选单窗:金蝶式 —— 只列已审核 + 还有未送量的源单,同一供应商锁定,已加入的标「已添加」不可再选;
 *   ③ 出单:合单走 /px/push/merge,**一张**目标单(docs 全部并进去,不是逐张);
 *   ④ 行号:行级「采购单号」= 合单**前**的订单号(逐行不同),「采购订单行号」= 合单**前**的订单行号;
 *      暂收单自己的行 id / source_line_key 才是合单**后**的行号(占用用它);
 *   ⑤ 删改:合单页面上整单/整行都能删,删完还能再选单补回来,补的时候**只补没有的行**;
 *   ⑥ 下游:检验/退回/入库逐行带「采购单号」,转ERP 行级 src_bill_no 用它(表头合单串不能当源单号)。
 *
 * 单测跑不了运行时,按仓库既有做法读源码钉住(同 approvalSeparation.test.js)。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const panelx = readFileSync(new URL('./PanelxList.vue', import.meta.url), 'utf8')
const glDialog = readFileSync(new URL('./GenerateLinesDialog.vue', import.meta.url), 'utf8')
const pickDialog = readFileSync(new URL('./MergePickDocsDialog.vue', import.meta.url), 'utf8')
const mergedDialog = readFileSync(new URL('./MergedDeliveryNoteDialog.vue', import.meta.url), 'utf8')
const singlePrint = readFileSync(new URL('./PurchaseOrderPrintDialog.vue', import.meta.url), 'utf8')
const selectVoucher = readFileSync(new URL('./SelectVoucherDialog.vue', import.meta.url), 'utf8')
const engine = readFileSync(new URL('../../business/engine.js', import.meta.url), 'utf8')
const pushHandler = readFileSync(new URL('../../../../backend/src/main/java/com/yinjia/mes/panel/PushGenerateHandler.java', import.meta.url), 'utf8')
const pxController = readFileSync(new URL('../../../../backend/src/main/java/com/yinjia/mes/controller/PxController.java', import.meta.url), 'utf8')
const buttonService = readFileSync(new URL('../../../../backend/src/main/java/com/yinjia/mes/service/ButtonService.java', import.meta.url), 'utf8')
const kingdee = readFileSync(new URL('../../../../backend/src/main/java/com/yinjia/mes/service/KingdeePushService.java', import.meta.url), 'utf8')
const voucherFlow = readFileSync(new URL('../../../../backend/src/main/java/com/yinjia/mes/service/VoucherFlowService.java', import.meta.url), 'utf8')
const puPrint = readFileSync(new URL('../../../../backend/src/main/java/com/yinjia/mes/service/PuPrintService.java', import.meta.url), 'utf8')
const en = readFileSync(new URL('../../i18n/locales/en.js', import.meta.url), 'utf8')

/** 取 onButton 里「合单生单」那一层分支(到「批量生单」那一段为止) */
function mergeBranch() {
  const at = panelx.indexOf('if (action === MERGE_GENERATE_ACTION)')
  assert.ok(at > 0, 'onButton 里缺「合单生单」分支')
  const end = panelx.indexOf("// 批量生单(2026-10-31 用户口径)", at)
  assert.ok(end > at, '找不到「合单生单」分支的结束位置(下一个分支)')
  return panelx.slice(at, end)
}

test('① 入口:只有采购订单的「生单 ▼」多出「合单生单」,点了先开**选单窗口**', () => {
  assert.match(panelx, /const MERGE_GENERATE_ACTION = '合单生单'/)
  assert.match(panelx, /const MERGE_GENERATE_PANELS = new Set\(\['PU_ORDER', 'SUPPLIER_PU_ORDER'\]\)/,
    '只挂采购订单(含供应商门户副本)')
  assert.match(panelx, /if \(canMergeGenerate\.value\) extra\.push\(MERGE_GENERATE_ACTION\)/,
    '下拉项由 canMergeGenerate 决定,别的地板面板不能出现')
  const branch = mergeBranch()
  assert.match(branch, /mergePickAction\.value = genMergeAction\.value/, '先把生单动作记下来')
  assert.match(branch, /mergePickVisible\.value = true/, '点它就弹选单窗口(金蝶 ERP 选单口径)')
  assert.ok(!/railChecked/.test(branch), '合单不再依赖左栏勾选(那条只服务「批量生单」)')
  // 选单窗确定 → 才打开合单页面(第三参 merge=true)
  assert.match(panelx, /function onMergeDocsPicked\(\{ nos, fromDelivery \}\)/,
    '选单窗要回一个单据号清单(2026-12-15 起还带 fromDelivery 标记,送货单带入也走这一入口)')
  assert.match(panelx, /openGenerateDialog\(mergePickAction\.value, list, true\)/,
    '选单确定后走 merge=true 的对话框(第三参)')
  // 少于两张当场说清,不要等填完才被后端拒
  assert.match(panelx, /list\.length < 2/, '合单至少要两张(后端 generateMerged 同口径)')
})

test('② 选单窗:金蝶口径 —— 已审核+有未送量、勾一张就只剩同一供应商、支持模糊搜索', () => {
  // 数据源与生单页面/后端校验同一份口径(行级剩余量),不是"只查单据头"的通用列表接口
  assert.match(pickDialog, /engine\.purchaseFlowSources\(/, '候选单必须走 /px/voucherFlow/sources(带剩余量)')
  assert.match(pickDialog, /condition\['供应商'\] = lockSupplier\.value/, '锁了供应商就把条件带上(服务端过滤)')
  assert.match(pickDialog, /const lockSupplier = computed\(\(\) => String\(props\.supplier \|\| chosenSupplier\.value \|\| ''\)\.trim\(\)\)/,
    '供应商锁:父组件给了用父组件的(合单页已有单据),否则由本次第一张勾选锁定')
  // 「勾选后一个后只出现同一供应商」——锁上就**重查**(不是把别家涂灰),并且刚勾的那张不能丢
  assert.match(pickDialog, /if \(on && sup && sup !== chosenSupplier\.value\) \{[\s\S]{0,120}?load\(1\)/,
    '勾第一张就把列表收窄到这家供应商')
  assert.match(pickDialog, /const pickedDocs = ref\(new Map\(\)\)/,
    '勾选要按单据快照存(单号→单据),否则翻页/重查后"勾了一下就没了"')
  assert.match(pickDialog, /const picks = \[\.\.\.pickedDocs\.value\.values\(\)\]/,
    '确定时用快照,不能按本页列表反查(跨页勾的单据不在本页里)')
  // 「支持模糊搜索」——关键字走服务端 broad-OR(单号/供应商/物料名),不再只按单号查
  assert.match(pickDialog, /keyword: String\(keyword\.value \|\| ''\)\.trim\(\)/, '关键字要透传给 /px/voucherFlow/sources')
  assert.match(pickDialog, /tt\('关键字：单号\/供应商\/物料'\)/, '关键字输入框要说明搜什么,且走 tt()')
  // 2026-12-05:「引擎」侧已重构成 outsourceFlowSources({...}) 的**解构默认值**写法
  // (原来那种 `{ …, pageNo = 1, pageSize = 20, keyword = '' })` 内联对象已不存在),
  // 断言跟着改成解构默认值 + 显式传参两处,口径不变:引擎得能把 keyword 透传给服务。
  assert.match(engine, /pageNo = 1, pageSize = 20, keyword = ''/, '引擎要能带 keyword')
  assert.match(engine, /request\.post\('\/px\/voucherFlow\/sources', \{[^}]*keyword[^}]*\}\)/,
    'keyword 要真的进 POST body')
  assert.match(pxController, /String keyword = body\.get\("keyword"\) == null \? null : String\.valueOf\(body\.get\("keyword"\)\)/,
    '控制器要把 keyword 交给服务')
  assert.match(voucherFlow, /queryService\.queryFormDataList\(sourcePanel, keyword, cond, pageNo, pageSize\)/,
    '服务端关键字要直通 queryFormDataList 的 broad-OR(单号/供应商/物料名都能命中)')
  assert.match(pickDialog, /function selectableRow\(row\)/, '选择列的可用判据要**只**看供应商锁')
  assert.ok(!/if \(addedOf\(row\)\) return false/.test(pickDialog),
    '已在合单里的单也要能再选(用户口径「也可以重新添加」)—— 去重由合单页面按 lineKey 做')
  // 状态列(2026-11-28 第二轮,客户「为什么会出现两个状态,一个状态就够了」):
  //   改为按**明细行**判的一列三态 —— 已完成(金蝶该行已收满) / 已添加(该行已在合单页面) / 可加入;
  //   单据级列纵向合并,状态只在明细行这一列,不再另出单据级状态列。
  assert.match(pickDialog, /row\.__line && row\.__line\.已完成/, '已完成 = 金蝶侧该行已收满')
  assert.match(pickDialog, /v-else-if="isLineAdded\(row\)"/, '已添加 = 该明细行已在合单页面')
  assert.match(pickDialog, /tt\('已完成'\)/, '已完成文案要走 tt()(英文界面不掉回中文)')
  assert.match(pickDialog, /tt\('已添加'\)/, '已添加文案要走 tt()')
  assert.match(pickDialog, /tt\('可加入'\)/, '可加入文案要走 tt()')
  assert.ok(!/function docState\(doc\)/.test(pickDialog),
    '单据级 docState 已由按行状态取代 —— 不要两套状态口径并存')
  assert.match(glDialog, /@confirm="onDocsPicked"/, '合单页面里要能接着选单(用户口径「也可以重新添加」)')
  // 勾了多家供应商当场拦(金蝶选单:必须先按往来单位筛)
  assert.match(pickDialog, /合单生单只能选同一供应商的采购订单，当前勾了/, '混了多家供应商要有一句明确的话')
})

test('②-金蝶式明细:一张单据拆成多行物料,单据级列合并单元格(2026-11-28 客户口径)', () => {
  // 客户原话:「物料罗列在一起,不好看是总共有哪些物料,改成和金蝶一样,一个单据,多个物料分行罗列出来」
  // ⇒ 一张单 = 一组行,组内一行一个物料;原来那种「前两个物料名用、拼一格」的摘要必须消失
  assert.ok(!/names\.join\('、'\)/.test(pickDialog), '不许再把多个物料拼进一格(那正是客户说"不好看"的写法)')
  assert.ok(!/function itemsText/.test(pickDialog), '物料摘要函数已由逐行明细取代')
  assert.match(pickDialog, /const flatRows = computed\(\(\) => \{/, '表格数据 = 单据 × 明细行摊平')
  assert.match(pickDialog, /__span: i === 0 \? items\.length : 0/, '组内第一行带整组的 rowspan,其余 0')
  assert.match(pickDialog, /:span-method="spanMethod"/, '单据级列靠 span-method 纵向合并')
  assert.match(pickDialog, /function spanMethod\(\{ row, columnIndex \}\)/, 'spanMethod 要能认列号')
  // 状态列按**行**判,不许跟单据编号/日期/供应商一起合并(2026-12-02 客户口径
  // 「这里应该显示每一行是否已完成或者可加入。而不是整个单据」——合并后组内第一行的结论盖住整张单)
  assert.match(pickDialog, /const SPAN_COLS = new Set\(\[0, 1, 2, 3, 4, 5\]\)/,
    '单据级列只合并前 6 列(勾选/序号/单号/日期/供应商/可送行数)')
  assert.ok(!/SPAN_COLS = new Set\(\[[^\]]*\b13\b/.test(pickDialog),
    '状态列(第 13 列)不许纵向合并,必须一行一格')
  assert.match(pickDialog, /row\.__line && row\.__line\.已完成/, '「已完成」按**本行**判(金蝶未入库 0)')
  assert.match(pickDialog, /v-else-if="isLineAdded\(row\)"/, '「已添加」也按行判(这一行在不在合单页面)')
  for (const col of ['行号', '物料编码', '物料名称', '规格型号', '单位', '数量', '金蝶未入库']) {
    assert.match(pickDialog, new RegExp(`tt\\('${col}'\\)`), `明细列要逐行显示「${col}」`)
  }
  assert.match(pickDialog, /function lineKeyOf\(row, item\)/, '明细行键要能和合单页面的 lineKey 对上')
  assert.match(pickDialog, /item\?\.\['_lineKey'\]/, '行键取服务端下发的 _lineKey(docNo#行id)')
  assert.match(glDialog, /:added-line-keys="addedLineKeys"/, '合单页面要把已加入的行键传给选单窗')
  assert.match(glDialog, /const addedLineKeys = computed\(\(\) => docs\.value\.flatMap/,
    '已加入行键 = 页面上各单明细的 lineKey 合起来')
  assert.match(pickDialog, /function isLineAdded\(row\)/, '已加入的那几行要能单独识别(灰显)')
  assert.match(pickDialog, /mpd-added-line/, '灰显靠行类名,样式在 scoped 里')
  // 勾选仍按单据(合单页面才是逐行挑),并有本页全选
  assert.match(pickDialog, /function toggleDoc\(doc, on\)/, '勾选按单据开着走')
  assert.match(pickDialog, /function toggleAllPage\(on\)/, '表头那颗 = 本页全选')
  assert.match(pickDialog, /const pickedDocs = ref\(new Map\(\)\)/, '选中态是「单号 → 单据快照」')
})

test('⑦ 选单窗能翻页:页数按服务端**过滤前**的候选总张数算(2026-12-02 客户报障「这个不能界面翻页」)', () => {
  // 现场:第一页只回 15 张(20 张里 5 张未审核/已送完被剔),原来用「本页条数 < 每页条数」判下一页
  //   ⇒ 「下一页」永远是灰的,后面 2000+ 张已审核订单根本选不到。
  assert.match(pickDialog, /<el-pagination/, '分页要换成分页条(页码 + 跳页),只留两颗按钮翻 100+ 页等于没修')
  assert.match(pickDialog, /:total="pagerTotal"/, '分页条的 total 走 pagerTotal')
  assert.match(pickDialog, /const pagerTotal = computed\(\(\) => Math\.max\(rawTotal\.value, pageNo\.value \* pageSize\)\)/,
    '页数按过滤前的候选总张数算,并至少覆盖当前页')
  assert.match(pickDialog, /rawTotal\.value = total/, 'rawTotalSize 从服务端拿(缺值才退回本页条数)')
  assert.match(pickDialog, /const total = Number\(res\?\.rawTotalSize\) > 0 \? Number\(res\.rawTotalSize\) : list\.length/,
    '候选总张数取服务端 rawTotalSize')
  // 空页不能停在那儿:服务端先分页再过滤,锁供应商后「这一家最老的几张单已送完」会让某页整页被剔空
  assert.match(pickDialog, /const MAX_SKIP = 4/, '空页自动往后跳要有上限')
  assert.match(pickDialog, /if \(p < pageTotal\) \{ p \+= 1; continue \}/, '本页空且后面还有页 ⇒ 往后跳')
  assert.match(pickDialog, /rawTotal\.value = Math\.min\(back\.total, p \* pageSize\)/,
    '最后一页也空 ⇒ 回退一页并把页数收窄(不要挂一张空页在最后)')
  assert.ok(!/rows\.length < pageSize/.test(pickDialog),
    '禁止再用「本页条数 < 每页条数」判下一页 —— 服务端是先分页、再在 Java 侧过滤')
  assert.match(pickDialog, /function onPageChange\(page\) \{ load\(page\) \}/, '分页条翻页走 load(page)')
  assert.match(pickDialog, /@current-change="onPageChange"/, '分页条要接 current-change')
  // 服务端:过滤前的总张数必须单独回一个键(别把"本页可加入张数"和"候选总张数"混成一个数)
  assert.match(voucherFlow, /int rawTotal = result\.get\("totalSize"\) instanceof Number n \? n\.intValue\(\) : -1;/,
    '服务端要取 queryFormDataList 的 totalSize 作为候选总张数')
  assert.match(voucherFlow, /resp\.put\("rawTotalSize", Math\.max\(rawTotal, out\.size\(\)\)\)/,
    '响应要带 rawTotalSize(翻页专用)')
  // 同一个坑:另一处采购流选单弹窗(SelectVoucherDialog)也用这个接口算页数
  assert.match(selectVoucher, /total\.value = result\.rawTotalSize \|\| result\.totalSize \|\| 0/,
    'SelectVoucherDialog 的页数也要按 rawTotalSize 算,否则同样翻不到第二页')
  // 翻页成真 ⇒ 勾选与供应商锁必须跨页活着(否则勾第 1 页、翻第 2 页就全丢了)
  assert.match(pickDialog, /function toggleAllPage\(on\) \{[\s\S]{0,400}?for \(const d of rows\.value\) map\.delete\(noOf\(d\)\)/,
    '「取消本页全选」只能放开本页的单据,别页的勾选要留着')
  assert.ok(!/pickedNos\.value = \[\]/.test(pickDialog), '勾选不能再整批清空(翻页/重查都不清)')
  assert.match(pickDialog, /if \(!props\.supplier && !props\.supplierLocked && !map\.size && chosenSupplier\.value\)/,
    '供应商锁只在"一张都不剩"时解除(供应商会话锁定态不参与),不能一翻页就消失')
})

test('②-合单送货单:选单窗供应商过滤锁死(2026-12-07 用户口径「供应商过滤必须、不能够打开」)', () => {
  // 供应商会话:不渲染供应商输入框、只出锁定条;数据范围另由服务端 QueryService 强制。
  assert.match(pickDialog, /supplierLocked: \{ type: Boolean, default: false \}/, '要有 supplierLocked 开关')
  assert.match(pickDialog, /supplierLabel: \{ type: String, default: '' \}/, '锁定态要有展示名')
  assert.match(pickDialog, /v-else-if="supplierLocked"/, '锁定条要渲染(供应商过滤已锁定)')
  assert.match(pickDialog, /v-if="!lockSupplier && !supplierLocked"/, '锁定态下供应商输入框必须藏掉(不能打开)')
  assert.match(pickDialog, /if \(props\.supplier \|\| props\.supplierLocked\) return/, '锁定态不再按勾选收窄供应商')
})

test('②-合单送货单:整单完成才过滤 + 行级已完成不显示 + 0 额度也列行 + 双击备注(2026-12-07 用户口径)', () => {
  // 「整单完成才需要过滤。是行明细的已完成不需要显示，也不做行过滤。」
  //   ⇒ 勾选框保留(默认 true)但只按整单过滤;行级已完成整列不显示、也不从候选行里剔除。
  assert.match(pickDialog, /const filterDone = ref\(true\)/, '「过滤已完成单据」默认勾上(整单口径)')
  assert.match(pickDialog, /includeDone: !filterDone\.value/, '服务端按整单过滤(includeDone 与勾选反向)')
  assert.match(pickDialog, /isDelivery\.value \? items : items\.filter\(\(it\) => !it\.已完成\)/, '送货单行级不剔除已完成')
  assert.match(pickDialog, /v-if="!isDelivery"[^>]*:label="tt\('状态'\)"/, '送货单隐藏行级状态列(不再显示已完成)')
  // 「打印也和合单生单一样,需要可以再加入订单」:弹窗内嵌同一个选单窗,续选只补没有的行。
  assert.match(mergedDialog, /<MergePickDocsDialog[\s\S]*mode="delivery"/, '弹窗内可继续选单')
  assert.match(mergedDialog, /已加入的明细只补还没进来的行/, '续选只补没有的明细')
  // 「单据分离也一样,和图三一样。也要可以叉掉单据」:按订单分组,单据头/行首都能删。
  assert.match(mergedDialog, /v-for="doc in docs"/, '按订单分组渲染')
  assert.match(mergedDialog, /删除本单/, '单据头可整单删除')
  assert.match(mergedDialog, /removeLine\(doc, row\)/, '行首可删行')
  assert.match(mergedDialog, /:source-panel="sourcePanel"/, '续选按当前来源面板')
  // 「赠品单独占一行」:弹窗提示写清,纸面拆分由 print-formats 负责(见 print-formats.test.js)。
  assert.match(mergedDialog, /赠品在纸上单独占一行/, '赠品行口径写进弹窗提示')
  assert.ok(!/if \(!it \|\| it\['已完成'\]\) continue/.test(mergedDialog), '加载明细不得再按 已完成 跳过')
  // 2026-12-07 用户口径「采购订单有金额和无金额的打印不要有打印额度限制」:
  // 默认数量 = 订单数量,不再按剩余可打禁用/提示。
  assert.match(mergedDialog, /本次数量: Number\(it\['数量'\] \?\? 0\)/, '默认数量 = 订单数量')
  assert.ok(!/可打印: printable/.test(mergedDialog), '不再有行级「可打印」闸门')
  assert.ok(!/noPrintDocNames/.test(mergedDialog), '不再有 0 额度警告条')
  assert.match(mergedDialog, /打印数量不设上限/, '提示打印不设额度')
  // 「可以双击行添加备注，不要引用行备注」。
  assert.match(mergedDialog, /@row-dblclick="onRowDblclick"/, '双击行打开备注')
  assert.match(mergedDialog, /ElMessageBox\.prompt/, '备注用输入弹窗')
  assert.match(mergedDialog, /备注: r\['备注'\] \|\| ''/, '提交本次备注')
  assert.match(mergedDialog, /remarkByKey/, '纸面按行键用本次备注(不引用订单行备注)')
})

test('采购订单打印不设额度上限(单张/合单,有金额/无金额;2026-12-07 用户口径)', () => {
  assert.ok(!singlePrint.includes(':max="capOf(row)"'), '单张弹窗不再按剩余可打封顶')
  assert.ok(!singlePrint.includes('本次打印数量超出可打印上限'), '单张弹窗不再拦超额')
  assert.match(singlePrint, /按订单数量填充/, '填充按钮改为按订单数量')
  assert.match(singlePrint, /打印数量不设上限/, '弹窗提示不设上限')
  assert.ok(!puPrint.includes('超出剩余可打'), '后端 printInternal 不再校验剩余可打')
  assert.ok(!mergedDialog.includes('可打印: printable'), '合单弹窗不再按额度禁用行')
  assert.match(mergedDialog, /打印数量不设上限/, '合单弹窗提示不设上限')
  // 2026-12-07 用户口径「不需要显示已送和剩余打印。选单界面只需要显示采购订单数量和已打印数量」。
  assert.ok(!mergedDialog.includes("tt('已送')"), '合单弹窗不再显示已送')
  assert.ok(!mergedDialog.includes("tt('剩余可打')"), '合单弹窗不再显示剩余可打')
  assert.match(pickDialog, /tt\('采购订单数量'\)/, '送货单选单显示采购订单数量')
  assert.match(pickDialog, /tt\('已打印数量'\)/, '送货单选单显示已打印数量')
  assert.match(voucherFlow, /已打印数量/, 'sources 回已打印数量')
  assert.match(puPrint, /printedByLine/, '已打印量按订单行汇总')
})

test('②-数量列:选单窗的数量列 = 金蝶未入库(2026-12-02 客户口径「剩余数量改为显示金蝶未入库数量」)', () => {
  // 客户原话:「剩余数量改为显示金蝶未入库数量」。为什么必须改:
  //   客户看的是"金蝶还欠多少货";「剩余」= MES 生单口径(数量−已生单),别人在金蝶里手工收过货时它看不出来,
  //   照它生单就会超收 —— 2026-11-23 转ERP 被金蝶以「部分数据已经构建了关联关系」拒过。
  assert.ok(!/tt\('剩余数量'\)/.test(pickDialog), '这一列不再叫「剩余数量」(否则等于把两个口径混在一个表头下)')
  assert.match(pickDialog, /tt\('金蝶未入库'\)/, '数量列标「金蝶未入库」')
  assert.match(pickDialog, /kingdeeUnrecvOf/, '取值走 2026-11-27 那套纯函数(与生单/分批两个对话框同源)')
  assert.match(pickDialog, /kingdeeShort/, '「剩余 > 金蝶未入库」仍要标黄提示超收风险')
  assert.match(pickDialog, /return un === null \? lineNum\(row, '剩余数量'\) : fmtQty\(un\)/,
    '金蝶没回传的行退回显示本系统剩余(旧单没有行执行量,显示 0/- 会被当成"金蝶不欠货")')
  assert.match(pickDialog, /function kdFallback\(row\) \{ return kdQty\(row\) === null \}/,
    '退回值要和金蝶值在视觉上分得开(灰斜体标记)')
  assert.match(pickDialog, /mpd-kd-fallback/, '退回显示的样式类')
  assert.match(pickDialog, /'本系统剩余'/, '悬浮提示里要并排列出本系统剩余,两个口径不一样时看得见差在哪')
  assert.match(pickDialog, /tt\('该行没有金蝶未入库量，显示的是本系统剩余'\)/,
    '没有金蝶值时的提示要说清这一格显示的是什么')
  // 数据源已带这个键(服务端 sources 把查询行的标签原样带回),别再让后端算一遍
  // 2026-12-05 二次修订(**撤回**「按行关闭状态拦」):实测金蝶 `close_state` 与「是否收满」100% 共线
  //   (收满 ⇒ 0、未收满 ⇒ 1,480+ 行无一例外),分不出「关闭」和「没收到货」;
  //   拿它拦 = 只要没收到货就不许生单,会把正常待收货的订单行全干掉(现场「所有单都可补 0」)。
  //   ⇒ 判定回到唯一有据可依的口径:**金蝶未入库 ≤ 0 ⇒ 已完成**。
  // 2026-12-12 再补一半:金蝶还没收满、但余量已被「已生单未转ERP」的在途单吃光,同样不能再生单
  //   (否则造出来的单推到金蝶必被拒,实例 PI-2026-12-0082);占用由 OrderLinePending 现算、不落表。
  assert.match(voucherFlow, /boolean done = kdLeft != null && effective <= 0\.000001/,
    '服务端按「金蝶未入库 − 在途占用 ≤ 0」判已完成')
  assert.match(voucherFlow, /OrderLinePending\.load\(jdbc/,
    '在途占用按 OrderLinePending 现算(作废/转ERP 后自动释放)')
  assert.match(voucherFlow, /item\.put\("已完成", done\)/, '服务端仍把结论落在「已完成」上(前端各窗统一认它)')
  assert.ok(!/金蝶已关闭/.test(voucherFlow), '「金蝶已关闭」判据必须已从服务端撤掉')
})

test('③ 后端:合单也校验同一供应商,且**先**校验供应商再校验数量', () => {
  const body = pushHandler.slice(pushHandler.indexOf('public Map<String, Object> generateMerged'))
  assert.match(body, /合单生单只允许\*\*同一供应商\*\*的单据/, '供应商不一致要有一句明确的话')
  assert.match(body, /至少要两张来源单据/, '合单至少两张')
  const supplierAt = body.indexOf('合单生单只允许')
  const capAt = body.indexOf('超出允许上限')
  assert.ok(supplierAt > 0 && capAt > supplierAt, '供应商校验要在数量校验之前(否则先报"某行超量",看不出是合单选错了)')
})

test('③ 出单:合单只出**一张**目标单(docs 全部并进去),走 /px/push/merge', () => {
  assert.match(engine, /export async function pushFlowMerge\(\{ panelCode, action, docs, batchNo, overRatio \}\)/, '合单提交本次超送比例')
  assert.match(engine, /request\.post\('\/px\/push\/merge', \{[^}]*overRatio \}\)/, '合单请求保留超送比例')
  assert.match(engine, /request\.post\('\/px\/push\/merge'/, '后端入口 /px/push/merge')
  assert.match(pxController, /@PostMapping\("\/push\/merge"\)/, '控制器要有 /push/merge')
  assert.match(panelx, /:merge="genMerge"/, '列表页要把合单开关传给对话框')
  assert.match(glDialog, /const merge = computed\(\(\) => !!props\.merge\)/)
  // 合单分支:一次 merge 调用 + 只回一张单(没有「生成清单/失败」那套逐张循环)
  const confirmBody = glDialog.slice(glDialog.indexOf('async function confirm('))
  assert.match(confirmBody, /props\.merge\s*\n?\s*\? await engine\.pushFlowMerge/, '合单走 pushFlowMerge')
  assert.match(confirmBody, /已合单生成/, '提示要说清是合单出的单')
  assert.match(confirmBody, /合单来源/, '提示里带上"哪几张订单合的"')
})

test('③-B 合单生单改批次号要生效:整单一个统一号,不再按采购订单分开(2026-12-17)', () => {
  // 用户口径:「合单生单改成一个统一的批次号(不要像现在这样根据采购订单分开来),
  //   一个批次号就可以管控整个生单。已打印的按之前的逻辑不变」
  // 前端:合单顶部一个输入框;每张来源单自己的批次号输入框在合单模式隐藏。
  const bar = glDialog.slice(glDialog.indexOf('class="gl-bar"'), glDialog.indexOf('class="gl-doc"'))
  assert.match(bar, /v-if="merge && meta\.batchFlow"/, '合单顶部要有统一批次号输入框')
  assert.match(bar, /v-model="mergeBatchNo"/, '统一批次号绑定 mergeBatchNo')
  assert.match(glDialog, /v-if="doc\.batchFlow && !merge"/, '按来源单的批次号输入框在合单模式不再显示')
  const confirmBody = glDialog.slice(glDialog.indexOf('async function confirm('))
  assert.match(confirmBody, /if \(meta\.batchFlow\) \{/, '合单与单张都要处理批次号输入')
  assert.match(confirmBody, /mergeManualBatch = String\(mergeBatchNo\.value \|\| ''\)\.trim\(\)/,
    '合单读顶部统一批次号')
  assert.match(confirmBody, /pushFlowMerge\(\{[\s\S]{0,200}?batchNo: mergeManualBatch/,
    '合单把统一批次号放顶层 batchNo 交给后端,不再随 docs[].batchNo 按单分开')
  assert.ok(!/manualBySource/.test(glDialog) && !/manualBySource/.test(pushHandler),
    '不再按来源单收集/认人工批次号')
  // 非合单(单张/批量)仍是按单输入,行为不变
  assert.match(glDialog, /if \(!props\.merge\) batchNoOf\[src\.sourceNo\] = firstFreePreview\(src\.lines\)/,
    '非合单仍按来源单预填各自的批次号')
  assert.match(confirmBody, /if \(manual\) d\.batchNo = manual/, '非合单仍按单提交 batchNo')
  // 后端 generateMerged:整张合单一个 unifiedBatch;首个未打印行现取一次后所有未打印行共用;
  // 已打印行仍取标签号、该物料只有一个已打印号时未打印量仍用该号(12-16 批号分账口径不变)。
  const merged = pushHandler.slice(pushHandler.indexOf('public Map<String, Object> generateMerged'))
  assert.match(merged, /String unifiedBatch = manual/, '整张合单一个统一批次号')
  assert.match(merged, /if \(unifiedBatch\.isEmpty\(\)\) unifiedBatch = batchService\.nextBatchNo\(code\)/,
    '没填人工号时只取一次号,后面所有未打印行共用')
  assert.match(merged, /if \(!printedBatch\.isEmpty\(\)\) rowBatch = printedBatch/,
    '已打印行仍用标签上的号(之前逻辑不变)')
  assert.match(merged, /else if \(mergedBatchOfMaterial\.containsKey\(code\)\) rowBatch = mergedBatchOfMaterial\.get\(code\)/,
    '该物料只有一个已打印号时未打印量仍沿用标签号(之前逻辑不变)')
  // 同一物料重复使用旧批次号:只提示、不拦截(用户口径 2026-12-15)
  assert.match(merged, /batchService\.priorBatchDoc\(code, rowBatch\)/, '合单复用旧号走统一历史查询')
  assert.match(merged, /本次仍按该批次号继续生单/, '提示要说清继续生单')
  assert.match(merged, /out\.put\("提示"/, '提示随生单结果返回')
  // 送货单带入的批次号也要回填到顶部的统一输入框(否则行上显示新号、生单还是自动号)
  assert.match(glDialog, /if \(props\.merge && !mergeConflict && mergeCandidate\) mergeBatchNo\.value = mergeCandidate/,
    '送货单带入批次号时同步到合单顶部的统一输入框')
})

test('④ 行号:行级「采购单号」= 合单前的订单号;占用仍用合单后的暂收行 id', () => {
  const body = pushHandler.slice(pushHandler.indexOf('public Map<String, Object> generateMerged'))
  assert.match(body, /if \(rowHasPoNo\) row\.put\("采购单号", p\.sourceNo\(\)\)/,
    '每一行写自己的来源订单号(合单前的号),不能只写在表头')
  assert.match(body, /targetHead\.put\(colLabel\(tgtDef, "来源单号", "来源单号"\), String\.join\("、", orderNos\)\)/,
    '表头放全部订单号(给人看)')
  assert.match(body, /newNo \+ "#" \+ tgtId/, '占用/反查写的是**合单后**的暂收行(单号#行id)')
  assert.match(body, /p\.lineKey\(\)/, '占用按来源行键记(合单前那一行的已送量),两种行号各司其职')
})

test('⑤ 合单页面:能选单补单(只补没有的明细),删除 = 明细行首一个叉', () => {
  // 选单按钮在合单页面顶部(用户口径「在合单生单页面多一个选择单据的按钮」)
  const bar = glDialog.slice(glDialog.indexOf('class="gl-bar"'), glDialog.indexOf('class="gl-doc"'))
  assert.match(bar, /v-if="merge"/, '选单按钮只在合单模式出现(批量生单是逐张出单,没有选单语义)')
  assert.match(bar, /tt\('选择单据'\)/, '顶部要有「选择单据」按钮')
  assert.match(glDialog, /<MergePickDocsDialog[\s\S]{0,400}?@confirm="onDocsPicked"/,
    '合单页面要挂选单弹窗,选完把明细补进来')
  assert.match(glDialog, /:added-nos="addedNos"/, '已在页面上的单据要传给选单窗(标「已添加」)')
  assert.match(glDialog, /:supplier="mergeSupplier"/, '供应商锁定要传给选单窗(合单只允许同一家)')

  // 只补没有的明细:按 lineKey 去重(已有行一律跳过)
  const addBody = glDialog.slice(glDialog.indexOf('async function onDocsPicked'))
  assert.match(addBody, /const have = new Set\(exist\.lines\.map\(\(r\) => r\.lineKey\)\)/, '已有行键集合')
  assert.match(addBody, /if \(have\.has\(row\.lineKey\)\) continue/, '已有的明细不许重复加进来')
  assert.match(addBody, /adoptDoc\(src\)/, '新单据整段纳入(默认值/勾选与首次打开同源)')
  assert.match(addBody, /该单据的明细已全部在合单页面中，无需重复添加/, '全都在了就说明白,不要静默什么都不做')

  // 删除:明细行首一个「叉」,点一下删这一行(2026-11-24 用户口径「直接在明细中加入一个叉点击后删除」)
  assert.match(glDialog, /function removeLine\(doc, row\)/, '要能删单行明细')
  assert.match(glDialog, /class="gl-x"[^>]*@click\.stop="removeLine\(doc, row\)"/,
    '明细每行要有一个可点的叉(删这一行)')
  assert.match(glDialog, /tt\('删除这一行'\)/, '叉要有 title,且走 tt()')
  assert.match(glDialog, /function removeDoc\(doc\)/, '删空某张单的行时要能整单撤掉(removeLine 内部调用)')
  assert.match(glDialog, /if \(!doc\.lines\.length\) removeDoc\(doc\)/, '删空了就整单撤掉,别留一段空表')
  // 单一入口:不再另挂「删除本单 / 操作列」,免得两个删除分不清
  assert.ok(!/tt\('删除本单'\)/.test(glDialog), '「删除本单」按用户口径撤掉(删除只剩行首那个叉)')
  assert.ok(!/tt\('删除行'\)/.test(glDialog), '「操作」列的删除行按用户口径已并入行首的叉')
  assert.ok(!/tt\('操作'\)/.test(glDialog), '去掉末尾那列「操作」')
  // 叉放在勾选列右边第一格:96vw 宽表横向滚动时也在视野内
  const xAt = glDialog.indexOf('class="gl-x"')
  const lineNoAt = glDialog.indexOf('prop="行号"')
  assert.ok(xAt > 0 && lineNoAt > xAt, '叉必须在「行号」列之前(行首第一格,不用滚到最右)')
})

test('⑥ 下游:检验/退回逐行带采购单号;入库行用它落「源单编号」;转ERP 行级 src_bill_no 用它', () => {
  assert.match(buttonService, /if \(r\.get\("采购单号"\) != null\) line\.put\("采购单号", r\.get\("采购单号"\)\)/,
    '检验审核自动生的退回行要带行级采购单号')
  assert.match(buttonService, /if \(r\.get\("采购单号"\) != null\) line\.put\("源单编号", r\.get\("采购单号"\)\)/,
    '入库行落的是**已有的 源单编号**(金蝶 src_bill_no 同名),不再另开 采购单号 列')
  assert.match(buttonService, /" 采购单号,"[\s\S]{0,80}" 送检数量/, '入库行取数 SELECT 要把采购单号取回来')
  assert.match(kingdee, /String linePo = str\(line\.get\("源单编号"\)\)/, '转ERP 行级优先用本行的 源单编号')
  assert.match(kingdee, /multiOrderHead/, '表头是"订单1、订单2"这种合单串时不能当 src_bill_no')
  assert.match(kingdee, /e\.put\("src_bill_no", hit\.billNo\(\)\)/, 'src_bill_no 写解析到的金蝶真实号')
})

test('多语言:合单 + 选单相关文案都有英文译文', () => {
  for (const k of ['合单生单', '确定合单生单', '已合单生成', '张采购订单合成一张',
    '合单生单只能选同一供应商的采购订单，当前勾了',
    // 2026-11-24 选单改版新增
    '选择单据', '选择采购订单', '删除本单', '删除行', '加入合单', '已添加', '可送数量',
    '只能选同一供应商的采购订单', '该单据的明细已全部在合单页面中，无需重复添加',
    '合单生单至少要两张采购订单，当前只有', '没有可加入的已审核采购订单',
    '把这张单据整单从合单页面移除', '把这一行从本次合单里移除',
    // 2026-11-24 第二轮:模糊搜索 + 勾一张就只剩同一供应商
    '关键字：单号/供应商/物料', '列表已只显示这一家的单据，可用关键字继续模糊搜索',
    '选单加入合单：已加入的明细只补还没进来的行，不会重复',
    // 2026-11-28 金蝶式明细行 + 第三种状态
    '部分已添加', '全选本页可加入的单据', '把这张单据的全部明细加入合单',
    '灰显的明细行已经在合单页面里', '已送完，仍可超送', '可送行数',
    // 2026-12-02 数量列改显示金蝶未入库
    '金蝶未入库', '该行没有金蝶未入库量，显示的是本系统剩余', '本系统剩余',
    '金蝶未入库 = 金蝶采购订单行还欠的货；没有金蝶回传的行显示本系统剩余',
    // 2026-12-08 合单生单补「已退回」列(与单张分批送料弹窗对齐)
    '已退回 = 这张订单行已退回的数量（MES 暂收退回单 + 金蝶采购退货单）；退货会把额度还给订单，因此已计入剩余与可送上限',
    '退货已把额度还给本行']) {
    const rx = new RegExp(`'${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}':\\s*'([^']*)'`)
    const m = en.match(rx)
    assert.ok(m, `en.js 缺词条:${k}`)
    assert.ok(!/[\u4e00-\u9fa5]/.test(m[1]), `en.js 的 ${k} 译文不应含中文`)
  }
})

test('多语言:选单窗与合单页面新增的中文全部走 tt()', () => {
  for (const src of [pickDialog, glDialog]) {
    const tpl = src.slice(0, src.indexOf('</template>')).replace(/<!--[\s\S]*?-->/g, '')
    const bare = tpl.split('\n')
      .filter((line) => /[\u4e00-\u9fa5]/.test(line))
      .filter((line) => !line.includes('tt('))
    assert.deepEqual(bare, [], '模板里出现未走 tt() 的中文:\n' + bare.join('\n'))
  }
})

/**
 * ⑦ 合单生单选单窗必须有「已退回」列(2026-12-08 用户口径)
 *
 * 「现在生单界面有退回数量但是合单生单界面没有，是不是需要补充完整」
 * —— 单张分批送料弹窗(BatchSendDialog)自始就有这一列，合单生单选单窗没有。
 * 这一列不是装饰:剩余 = 数量 − 已生单 + 已退回，没有它现场看「已生单满、剩余 0」会误判
 * 额度永远回不来(PI-2026-12-0006 那次就是这么卡住的)。
 */
test('⑦ 合单生单选单窗有「已退回」列,且数据来自服务端 sources', () => {
  assert.match(pickDialog, /lineNum\(row, '已退回数量'\)/, '合单选单窗要显示 已退回数量')
  assert.match(pickDialog, /function retQty\(row\)/, '要有 retQty 取值函数(用于标色与悬浮提示)')
  assert.match(pickDialog, /\.mpd-ret \{/, '已退回 > 0 要有独立标色样式(与超收黄字区分)')
  // 悬浮提示要把退回量单独说清,否则"已生单满但剩余>0"无法解释
  assert.match(pickDialog, /退货已把额度还给本行/, '悬浮提示里要解释已退回')
  // 数据来源:后端 sources 已经把该键放进每一行(不允许前端自己再算一遍)
  assert.match(voucherFlow, /item\.put\("已退回数量", round\(ret\)\)/, '服务端 sources 必须返回 已退回数量')
})

/**
 * ⑧ 退货回冲的行号键必须归一化(2026-12-08)
 *
 * 实测两个列的取值形态不一致:bl_pu_order.行号 存 "1.0000"/"2.0000"(也有一批 "5"),
 * qc_return_detail.采购订单行号 存 "1"/"3" —— 回冲是拿行号当 Map 键精确匹配的,
 * 形态不一致就永远对不上 ⇒ 一旦有已审核退回单,回冲会静默失效。
 * (本地账套现存 MES 退回单全部未审核,故无法在现网数据上直接复现金额,属结构性隐患。)
 */
test('⑧ 退货回冲按归一化行号匹配(否则 1 与 1.0000 对不上 ⇒ 回冲失效)', () => {
  const batch = readFileSync(new URL('../../../../backend/src/main/java/com/yinjia/mes/service/BatchService.java', import.meta.url), 'utf8')
  assert.match(batch, /public static String normLineNo\(String raw\)/, '必须有行号归一化函数')
  assert.match(batch, /stripTrailingZeros/, '归一化要真的吃掉小数尾零')
  // 两个消费点都要走归一化
  assert.match(voucherFlow, /return BatchService\.normLineNo\(String\.valueOf\(v\)\)/, 'VoucherFlowService.lineNoOf 要归一化')
  assert.match(pushHandler, /return BatchService\.normLineNo\(String\.valueOf\(v\)\)/, 'PushGenerateHandler.lineNoOf 要归一化')
  // 来源两端都归一化:Map 的键(写入)也要归一化
  const start = batch.indexOf('>> returnedByOrders(')
  const returns = batch.slice(start, batch.indexOf('public List<Map<String, Object>> linksOfBatch', start))
  assert.equal((returns.match(/String k = normLineNo\(rs\.getString\(2\)\)/g) || []).length, 2,
    'MES、金蝶退货均按批量查询第 2 列归一化行号')
  assert.equal((returns.match(/computeIfAbsent\(rs\.getString\(1\)\.trim\(\)/g) || []).length, 2,
    '两路回冲按第 1 列采购订单号隔离')
})

/**
 * ⑨ 金蝶采购退货单必须进「已退回」(2026-12-08)
 *
 * 现场经常直接在金蝶里对已转ERP 的入库单做整张退货,那种退货不经过 MES;
 * 原来 returnedByOrderLine 只查 MES 暂收退回单 ⇒ 金蝶退货看不见 ⇒ 占用永远退不掉。
 */
test('⑨ 金蝶采购退货单(erp_pur_ret_line)并入退货回冲,且防重复计算', () => {
  const batch = readFileSync(new URL('../../../../backend/src/main/java/com/yinjia/mes/service/BatchService.java', import.meta.url), 'utf8')
  assert.match(batch, /FROM erp_pur_ret_line/, '要读金蝶采购退货镜像表')
  // 2026-12-09 口径已放宽(用户口径「只要金蝶那边有退货单就返回已退回」)⇒ C 与 Z 都算,断言跟着改\n  assert.match(batch, /金蝶单据状态[^=]*\)\s*IN \(N'C', N'Z'\)/, '认已审核(C)与已作废/暂存(Z)的退货单')
  // 去重:MES 自己的暂收退回单也能转ERP,同一笔退货不能算两次
  assert.match(batch, /NOT EXISTS \(SELECT 1 FROM qc_return q/, '要与 MES 已推金蝶的退回单去重')
  // 缺表要降级 + 留痕,不许静默失败
  assert.match(batch, /读金蝶采购退货镜像失败/, '缺表(未跑迁移)要 log.warn 留痕')
})
