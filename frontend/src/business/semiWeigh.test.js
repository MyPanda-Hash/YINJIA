/** 分次复称只读秤，整锅确认后每秤打印一袋。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { verifiedBags } from '../views/mobile/semiBagSubmission.js'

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
  assert.doesNotMatch(tpl, /称重后自动打印这一件的标签/)
  // 文案要把"不能手填"说清楚(现场最容易问的就是"秤没接通能不能先填个数")
  assert.match(tpl, /不能手填/, '提示里必须写明不能手填')
  assert.match(tpl, /不接受手工填写重量/, '秤没读数时的提示也要写明不接受手填')
})

test('分次复称独立保存，提交仅使用本锅流水合计和最终必填水分', () => {
  const tpl = codeOnly(DOC_VUE)
  const append = tpl.slice(tpl.indexOf('async function appendWeight'), tpl.indexOf('async function removeLast'))
  const submit = tpl.slice(tpl.indexOf('async function submitWeight'), tpl.indexOf('async function undoBatch'))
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
  assert.match(submit, /head.value.按袋打印 !== true/)
  assert.match(submit, /按袋打印: true/)
  assert.match(submit, /ElMessageBox.confirm/)
  assert.match(submit, /rows.map[\s\S]*fmtQty\(r.重量\)/)
  assert.doesNotMatch(submit, /askLabelCopies|copies/)
  assert.match(submit, /refreshed && verifiedBags[\s\S]*if \(!bags\)[\s\S]*printPieceLabels\(.*pieces: bags/)
  assert.match(tpl, /v-if="!piece"/)
  assert.match(DOC_VUE, /const piece = computed\(\(\) => pieces\.value\[0\] \|\| null\)/)
})


test('单据页:整锅只有一个重新过秤入口，已领任意一袋禁用，补打可单选', () => {
  const tpl = codeOnly(DOC_VUE)
  assert.match(tpl, /重新过秤/, '按钮文案')
  assert.equal(tpl.match(/@click="undoBatch"/g)?.length, 1)
  assert.match(tpl, /pieces.value.some\(p => !!p.领料单号 \|\| p.已灌料\)/)
  assert.match(tpl, /:disabled="busy \|\| loading \|\| issued"/)
  assert.match(tpl, /await askLabelCopies[\s\S]*await printPieceLabels\(.*pieces: \[p\], copies/)
  assert.match(DOC_VUE, /\/px\/semi\/print\/undo/, '仍调撤回接口')
})

test('后端:拒绝重复提交，逐秤生成成品并返回完整明细', () => {
  assert.match(SERVICE, /int existing = nullToInt\(jdbc\.queryForObject\(/, '先数已有件')
  assert.match(SERVICE, /if \(existing > 0\) \{/, '已有件就拒绝')
  assert.match(SERVICE, /for \(var row : weights.rows\(\)\)[\s\S]*insertPiece[\s\S]*out.put\("明细", pieces\)/)
  // 手填的口子已经从前端删掉,后端提示也别再教人"手填本件重量"
  assert.doesNotMatch(SERVICE, /手填本件重量/, '错误提示不许再提手填')
  assert.match(REWEIGH, /不接受手工填写重量/, '错误提示要写明不接受手填')
})

const rows = [{ 行id: 11, 重量: 2.5 }, { 行id: 12, 重量: 2.5 }, { 行id: 13, 重量: 1.3456 }]
const saved = {
  混料单号: 'PL1', 重量: 6.3456, 件重合计: 6.3456, 件数: 3,
  明细: rows.map((r, i) => ({
    行id: 41 + i, 序号: i + 1, 重量: r.重量, 批次号: 'A', 生产日期: '2026-12-29',
    打印次数: 0, 二维码内容: 'TB|A|' + r.重量 + '|B' + r.行id,
  })),
}
const doc = { ...structuredClone(saved), 产品编码: 'TB' }
test('首打按秤序保留等重两袋的独立袋码和末袋四位小数', () => {
  assert.equal(verifiedBags('PL1', rows, 6.3456, saved, doc), doc.明细)
  const single = { ...doc, 重量: 2.5, 件重合计: 2.5, 件数: 1, 明细: doc.明细.slice(0, 1) }
  assert.equal(verifiedBags('PL1', rows.slice(0, 1), 2.5, single, single), single.明细)
})

test('旧服务、漏袋、重复件、袋码错配、重量漂移、已打印或刷新失败均不得首打', () => {
  for (const patch of [
    { 明细: undefined }, { 明细: doc.明细.slice(0, 1) }, { 件数: 1 }, { 件重合计: 6.3455 },
    { 混料单号: 'PL2' },
  ]) {
    assert.equal(verifiedBags('PL1', rows, 6.3456, { ...saved, ...patch }, doc), null)
    assert.equal(verifiedBags('PL1', rows, 6.3456, saved, { ...doc, ...patch }), null)
  }
  for (const patch of [
    { 行id: 42 }, { 二维码内容: 'TB|A|2.5|B12' }, { 二维码内容: 'TB|A|2.5' },
    { 二维码内容: 'TB|A|6.3456|B11' }, { 重量: 2.5001 }, { 打印次数: 1 },
  ]) {
    const bad = structuredClone(doc)
    Object.assign(bad.明细[0], patch)
    assert.equal(verifiedBags('PL1', rows, 6.3456, bad, bad), null)
  }
  assert.equal(verifiedBags('PL1', rows, 6.3456, saved, null), null)
  assert.equal(verifiedBags('PL1', rows, 6.3456, { ...saved, 重量: 2.5 }, doc), null)
})

test('单据页:标识卡仍走共用出纸模块(不许自己拼 HTML / 调打印层)', () => {
  assert.match(DOC_VUE, /printPieceLabels/, '走 business/semiLabelPrint.js')
  assert.doesNotMatch(codeOnly(DOC_VUE), /printInPage|semiLabelHtml/, '页面里不许自己出纸')
})
