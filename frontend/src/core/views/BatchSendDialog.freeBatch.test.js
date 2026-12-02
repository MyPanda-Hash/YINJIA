import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

/**
 * BatchSendDialog.freeBatch.test.js — 钉住「生单不再被打印记录占位批次号」(2026-12-02)
 *
 * 用户原话:「这样，生单里面就不要打印的占位了批次号了。可以自由生单」
 *
 * 原口径(2026-10-04)是「材料码上印了哪个号,生单就必须用哪个号」——勾了已打印行时
 * 顶部批次号被**锁死**为该号、还按号拆单、"多批次号混送"直接拦。
 * 材料码改两段式后卡面批次是手写的、系统里没有号,这条锁定就成了纯碍事:
 *   ① 勾了已打印行,顶部批次号输入框**依然可填可改**;
 *   ② 已打印待生单表**不再显示**打印记录上的批次号(那列会让人以为号来自打印);
 *   ③ 提交只按顶部那个号生成**一张**单(不再按号拆单、不再拦混送)。
 *
 * 守卫方式与本项目其它弹窗测试一致:读源码断言(不起浏览器)。
 */
const src = readFileSync(new URL('./BatchSendDialog.vue', import.meta.url), 'utf8')
/** 模板(到 </el-dialog>)——不能用 indexOf('</template>'),第一个命中是列插槽收尾 */
const tpl = src.slice(src.indexOf('<template>'), src.indexOf('</el-dialog>')).replace(/<!--[\s\S]*?-->/g, '')

test('① 批次号输入框不被打印记录锁住:没有 batchLocked / 没有锁定提示', () => {
  assert.ok(!tpl.includes('batchLocked'), '模板里不应再有 :disabled="batchLocked" 这类锁定')
  assert.ok(!tpl.includes('bsd-batch-lock'), '「已按材料码批次号锁定」的提示与样式应已删除')
  assert.ok(!src.includes('printedBatches'), '不该再有"下层勾选涉及哪些批次号"的推导')
  assert.ok(/class="bsd-batch-inp"/.test(tpl), '批次号输入框本身还在(号由这里自由填)')
  assert.match(tpl, /:placeholder="tt\('生单时按当天日期生成'\)"/, '预填仍是"生单时按当天日期生成"')
})

test('② 「已打印待生单」表不再显示打印记录上的批次号列', () => {
  const printedBlock = tpl.slice(tpl.indexOf('bsd-printed-title'), tpl.indexOf('el-table-column prop="打印单号"'))
  assert.ok(printedBlock.length > 0, '应能截到「已打印待生单」这一段')
  // 只查**列定义**:提示语里出现"批次号"是正常的(它在说"按上面填的批次号")
  const cols = [...printedBlock.matchAll(/<el-table-column[^>]*>/g)].map((m) => m[0])
  assert.ok(cols.length > 4, '这一段应有多列(截取是否命中要看命中数)')
  assert.deepEqual(cols.filter((c) => c.includes('批次号')), [], '这一段不该再有「批次号」列')
  assert.ok(printedBlock.includes('打印记录不再决定批次号'), '应有一句提示:批次号由上面填、打印记录不再决定')
})

test('③ 提交:只按顶部输入框那个号生成一张单(不拆单、不拦多批次混送)', () => {
  const confirmIdx = src.indexOf('async function confirm()')
  const body = src.slice(confirmIdx, src.indexOf('\n}', src.indexOf('emit(\'update:modelValue\', false)', confirmIdx)) + 2)
  assert.equal((body.match(/batchFlowGenerate\(/g) || []).length, 1, '一次提交只调一次 batchFlowGenerate')
  assert.ok(!/byBatch/.test(body), '不该再按批次号分组 for 循环多次生成')
  assert.ok(!/resvKeys/.test(body), '不该再统计已打印行的批次号')
  assert.match(body, /const target = String\(batchNo\.value \|\| ''\)\.trim\(\)/, '目标号 = 顶部输入框')
  assert.match(body, /\.\.\.\(target \? \{ batchNo: target \} : \{\}\)/, '空号不传 batchNo(后端按当天取号)')
  assert.ok(!/ElMessageBox/.test(src), 'multi-batch 的确认弹窗已撤,ElMessageBox 不该还 import/使用')
})

test('④ 默认不勾已打印行(隔离语义没变:必须显式勾)', () => {
  const loadIdx = src.indexOf('async function load(')
  const body = src.slice(loadIdx, src.indexOf('async function', loadIdx + 10))
  assert.match(body, /printedPicked\.value = \[\]/, '每次开窗下层勾选清空(不默认勾已打印行)')
})

test('④ 多语言:本轮改的提示词条在 en.js 有译名', () => {
  const en = readFileSync(new URL('../../i18n/locales/en.js', import.meta.url), 'utf8')
  for (const k of ['勾选即按上面填的批次号生单（打印记录不再决定批次号）', '生单时定号']) {
    assert.ok(en.includes("'" + k + "'"), `en.js 缺词条:${k}`)
  }
})
