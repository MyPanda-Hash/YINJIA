import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const vue = readFileSync(fileURLToPath(new URL('./DocSheet.vue', import.meta.url)), 'utf8')

/**
 * 2026-12-12 用户口径：「立项申请表在填写草稿的时候，内容的字体颜色太淡了，应该是加深一点颜色」。
 * 根因：可编辑格是 Element 输入框，沿用默认色 #606266；纸面其它文字是 #222 ⇒ 一填就浅一档。
 * 这条守卫钉住：① 只对 RD_APPROVAL 生效；② 单行(.as-cell-input)与大段(.as-fill-input)两类都要覆盖。
 */
test('① 纸面根节点带面板类（否则样式无法按面板隔离）', () => {
  assert.ok(vue.includes(":class=\"'as-panel-' + panelCode\""), '根节点缺 as-panel-<code> 类')
})

test('② 立项申请的可编辑文字统一到纸面墨色 #222（两类输入容器都覆盖）', () => {
  const rules = vue.split('\n').filter((l) => l.includes('.el-input__inner') || l.includes('.el-textarea__inner'))
  const ink = rules.filter((l) => l.includes('.as-panel-RD_APPROVAL'))
  assert.ok(ink.some((l) => l.includes('.as-cell-input') && l.includes('.el-input__inner')), '缺单行输入框规则')
  assert.ok(ink.some((l) => l.includes('.as-fill-input') && l.includes('.el-textarea__inner')), '缺大段正文(textarea)规则')
  assert.ok(vue.includes('color: #222;'), '加深色值应为纸面墨色 #222')
})

test('③ 不许写成全局规则（会顺手改掉项目实施计划等其它 DocSheet 面板）', () => {
  const block = vue.slice(vue.indexOf('.as-panel-RD_APPROVAL .as-cell-input'), vue.indexOf('.as-panel-RD_APPROVAL .as-cell-input') + 900)
  const selectors = block.split('\n').filter((l) => l.trim().endsWith(','))
  for (const s of selectors) {
    if (!s.trim()) continue
    assert.ok(s.trim().startsWith('.as-panel-RD_APPROVAL'), '发现未按面板隔离的选择器：' + s.trim())
  }
})
