/**
 * percentDisplay.test.js —— 「理论水分」默认带百分号（2026-12-08 用户口径）
 *
 * 用户原话（截图红字）：「这个默认加一个百分号」—— 成型工艺清单·灌料·理论水分 显示 0.04，
 * 希望纸面上带 %。
 *
 * 关键约束（别改错方向）：**只加显示，不把 % 写进值**。
 *   纸面公式 (1-理论水分%)/(1-实际水分%) 要按数字取这一格（core/mold/recipeSheet.test.js 里有
 *   Number(理论水分)/100 的闭环断言）；值里塞 % ⇒ Number() 变 NaN ⇒ 重演 2026-11-03
 *   「理论水分恒 0.00%、公式算不出数」那类事故。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { percentText } from '../panel/percentText.js'
import { recordSheetConfigs } from './recordSheetConfigs.js'

const vue = readFileSync(fileURLToPath(new URL('./RecordSheetPanels.vue', import.meta.url)), 'utf8')
const sheet = readFileSync(fileURLToPath(new URL('../mold/recipeSheet.js', import.meta.url)), 'utf8')

test('① percentText：补 %、幂等、空值不加', () => {
  assert.equal(percentText('0.04'), '0.04%')
  assert.equal(percentText(0.04), '0.04%')
  assert.equal(percentText('3.74'), '3.74%')
  assert.equal(percentText('0.04%'), '0.04%', '已带 % 不能再叠加成 %%')
  assert.equal(percentText(' 0.04% '), '0.04%', '先 trim 再判')
  assert.equal(percentText(''), '', '空值不加（避免纸上孤零零一个 %）')
  assert.equal(percentText(null), '')
  assert.equal(percentText(undefined), '')
})

test('② 配置：只有「理论水分」标了 percent', () => {
  const cells = []
  for (const cfg of Object.values(recordSheetConfigs)) {
    for (const sec of cfg.sections || []) {
      for (const row of sec.rows || []) {
        for (const c of row.grid || []) if (c && c.percent) cells.push(c.key)
      }
    }
  }
  assert.deepEqual(cells, ['理论水分'], 'percent 目前只应出现在 理论水分 这一格：' + cells.join(','))
})

test('③ 渲染：编辑态右侧常显 %；只读态用 percentText 补 %', () => {
  assert.ok(vue.includes('percentText'), '要引入 percentText')
  assert.ok(vue.includes('v-else-if="c.percent"'), '缺 c.percent 的输入分支')
  assert.ok(vue.includes('rs-pct-suffix'), '输入框右侧要常显 %')
  assert.ok(vue.includes(':text="percentText(head[c.key])"'), '只读态要用 percentText（否则纸面不带 %）')
})

test('④ 值必须仍是数值：计算器写「理论水分」时不能把 % 拼进去', () => {
  assert.ok(sheet.includes('理论水分: fixed(result.actual_moisture * 100, 2)'),
    '计算器落格必须保持纯数字（公式要 Number() 它）')
})
test('⑤ 落库值补 %（X烧结添加比例）：幂等，且计算器确实用它', async () => {
  const { withPercent, percentText } = await import('../panel/percentText.js')
  assert.equal(withPercent(fmtLike(26.5)), '26.5%')
  assert.equal(withPercent('26.5%'), '26.5%', '已有 % 不叠加成 %%')
  assert.equal(percentText, withPercent, '显示与落库共用同一函数（口径只有一份）')
  const dlg = readFileSync(fileURLToPath(new URL('../xsinter/XsinterCalcDialog.vue', import.meta.url)), 'utf8')
  assert.ok(dlg.includes("添加比例: withPercent(fmt(percentOf(actual), 'ratio'))"), 'X烧结添加比例落库要补 %')
})

/** 模拟 X烧结的 fmt(…, 'ratio')：2 位去尾零 */
function fmtLike(n) { return String(Math.round(n * 100) / 100) }
