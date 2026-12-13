/**
 * semiWeigh.test.js — 「半成品称重 = 一件成品,只认电子秤,点一下就提交」(2026-12-07 用户口径)
 *
 * 用户原话:「混料完成后,需要重新过秤的,不能手动填数。不是重新加一件,而是得到混料后的成品,
 *   称重提交就可以了。直接确认就提交了。只有一件就是混料bom表头的成品。」
 *
 * ⇒ 这一组守卫钉住四件事,防止下次"为了兼容秤没接通"把输入框和加件逻辑加回来:
 *   ① **没有手填重量的口子**:单据页不许有重量输入控件 / 「取秤值」中转 / 「称重加一件」;
 *   ② **点一下就用秤值提交**:按钮给的是 `liveQty`(电子秤稳定读数),不是任何输入框的值;
 *   ③ **一张混料单只有一件**:后端 `weigh` 见到已有件就拒绝,序号恒为 1;
 *   ④ **出纸仍走共用模块**(页面里不许自己拼标签 HTML / 调打印层)。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const DOC_VUE = readFileSync(join(here, '../views/mobile/MobileSemiPrintDoc.vue'), 'utf8')
const SERVICE = readFileSync(
  join(here, '../../../backend/src/main/java/com/yinjia/mes/service/SemiPrintService.java'), 'utf8')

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

test('单据页:点一下「称重提交」= 直接拿电子秤稳定读数落库', () => {
  const tpl = codeOnly(DOC_VUE)
  // 按钮只在有稳定读数时可点(而不是等输入框有值)。
  // 2026-12-11 用户口径「这个水分是混完料才能填的」+「水分应该是必填了」⇒ 判据多了**物料水分必填**这一条:
  // 没有秤读数 或 没填水分,都不许点(重量依旧只认秤,水分是必填格,不是重量输入口)。
  assert.match(tpl, /@click="submitWeight"/, '提交按钮绑 submitWeight')
  assert.match(tpl, /:disabled="!\(liveQty > 0\) \|\| !moistureOk"/, '没有稳定读数 / 没填水分时按钮不可点')
  assert.match(tpl, /liveQty > 0 \?/, '按钮上直接把秤值写出来,现场点前能核对')
  // 落库取的就是 liveQty,不许出现别的来源
  assert.match(DOC_VUE, /const w = Number\(liveQty\.value\)/, '提交的重量必须取自电子秤实时读数')
  assert.match(DOC_VUE, /\/px\/semi\/print\/weigh/, '仍走同一个称重接口')
  // 只有一件:已经有件就不给按钮
  assert.match(tpl, /v-if="!piece"/, '已称过后不再给称重按钮')
  assert.match(DOC_VUE, /const piece = computed\(\(\) => pieces\.value\[0\] \|\| null\)/, '成品 = 这一单的第一件')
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
  assert.match(SERVICE, /不接受手工填写重量/, '错误提示要写明不接受手填')
})

test('单据页:标识卡仍走共用出纸模块(不许自己拼 HTML / 调打印层)', () => {
  assert.match(DOC_VUE, /printPieceLabels/, '走 business/semiLabelPrint.js')
  assert.doesNotMatch(codeOnly(DOC_VUE), /printInPage|semiLabelHtml/, '页面里不许自己出纸')
})
