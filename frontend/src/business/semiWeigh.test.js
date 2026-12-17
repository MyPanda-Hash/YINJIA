/** 分次复称只读秤，累计确认后整锅只生成一件。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const DOC_VUE = readFileSync(join(here, '../views/mobile/MobileSemiPrintDoc.vue'), 'utf8')
const SERVICE = readFileSync(
  join(here, '../../../backend/src/main/java/com/yinjia/mes/service/SemiPrintService.java'), 'utf8')
const REWEIGH = readFileSync(
  join(here, '../../../backend/src/main/java/com/yinjia/mes/service/SemiReweigh.java'), 'utf8')

/** 只看模板与代码,不看注释(注释里正解释"为什么不再手填",直接匹配整文件会假红) */
function codeOnly(src) {
  return src
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
}

test('单据页:没有手填重量的口子(用户口径「不能手动填数」)', () => {
  const tpl = codeOnly(DOC_VUE)
  assert.doesNotMatch(tpl, /el-input-number/, '不许再有重量输入控件')
  assert.doesNotMatch(tpl, /v-model="weight"/, '不许再有重量双向绑定')
  assert.doesNotMatch(tpl, /本件重量/, '「本件重量」这个手填占位符要消失')
  assert.doesNotMatch(tpl, /称重加一件|称重 · 加一件/, '不再是"加一件"的口径')
  assert.doesNotMatch(tpl, /取秤值/, '不再需要「取秤值」中转:点提交就是取秤值')
  assert.doesNotMatch(tpl, /称重后自动打印这一件的标签/, '只有一件,自动打印不需要勾选框')
  // 文案要把"不能手填"说清楚(现场最容易问的就是"秤没接通能不能先填个数")
  assert.match(tpl, /不能手填/, '提示里必须写明不能手填')
  assert.match(tpl, /不接受手工填写重量/, '秤没读数时的提示也要写明不接受手填')
})

test('分次复称独立保存，提交仅使用本锅流水合计和最终必填水分', () => {
  const tpl = codeOnly(DOC_VUE)
  const append = tpl.slice(tpl.indexOf('async function appendWeight'), tpl.indexOf('async function removeLast'))
  const submit = tpl.slice(tpl.indexOf('async function submitWeight'), tpl.indexOf('async function undoOne'))
  assert.match(tpl, /:disabled="!canAppend" @click="appendWeight"/)
  assert.match(tpl, /const canAppend = computed\(.*!busy.value && liveQty.value > 0/)
  assert.match(append, /const w = Number\(liveQty\.value\)/)
  assert.match(append, /重量: w, 最后行id: last, 请求号: finishRequestId\(\)/)
  assert.match(append, /\/px\/semi\/print\/append/)
  assert.doesNotMatch(append, /printPieceLabels|\/px\/semi\/print\/weigh/)
  assert.match(tpl, /\/px\/semi\/print\/undoLast/)
  assert.match(tpl, /:disabled="!weigh.ready \|\| !moistureOk \|\| busy \|\| loading" @click="submitWeight"/)
  assert.match(submit, /\/px\/semi\/print\/weigh/)
  assert.match(submit, /最后行id: last.行id, 物料水分: m.value/)
  assert.doesNotMatch(submit, /liveQty|重量:/)
  assert.match(submit, /printPieceLabels\(.*pieces: \[one\]/)
  assert.match(tpl, /v-if="!piece"/)
  assert.match(DOC_VUE, /const piece = computed\(\(\) => pieces\.value\[0\] \|\| null\)/)
})


test('单据页:称错了走「重新过秤」(撤回那一件再称)', () => {
  const tpl = codeOnly(DOC_VUE)
  assert.match(tpl, /重新过秤/, '按钮文案')
  assert.match(tpl, /undoOne\(p\)/, '撤回走 undo')
  assert.match(DOC_VUE, /\/px\/semi\/print\/undo/, '仍调撤回接口')
})

test('后端:一张混料单只许一件成品,第二件直接拒绝', () => {
  assert.match(SERVICE, /int existing = nullToInt\(jdbc\.queryForObject\(/, '先数已有件')
  assert.match(SERVICE, /if \(existing > 0\) \{/, '已有件就拒绝')
  assert.match(SERVICE, /只有一件成品/, '拒绝理由要说清"只有一件成品"')
  assert.match(SERVICE, /int seq = 1;/, '序号恒为 1(不再 +1 累加)')
  assert.doesNotMatch(SERVICE, /int seq = 1 \+ nullToInt/, '不许再按已有件数算序号')
  // 手填的口子已经从前端删掉,后端提示也别再教人"手填本件重量"
  assert.doesNotMatch(SERVICE, /手填本件重量/, '错误提示不许再提手填')
  assert.match(REWEIGH, /不接受手工填写重量/, '错误提示要写明不接受手填')
})

test('单据页:标识卡仍走共用出纸模块(不许自己拼 HTML / 调打印层)', () => {
  assert.match(DOC_VUE, /printPieceLabels/, '走 business/semiLabelPrint.js')
  assert.doesNotMatch(codeOnly(DOC_VUE), /printInPage|semiLabelHtml/, '页面里不许自己出纸')
})
