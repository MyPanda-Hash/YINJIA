import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const read = (p) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8')
const sheet = read('./DataRecordSheet.vue')
const panels = read('./RecordSheetPanels.vue')
const list = read('./PanelxList.vue')

/**
 * 2026-12-12 用户口径：「这个样品这个字段不能进行修改吗？」
 *   ⇒ 动态样品列（样品1..N）**只允许改显示别名**，显隐仍锁死（列数只跟「样品数」走）。
 *   另外修掉一个隐患：字段编辑保存的面板码原先写死在 DataRecordSheet 里。
 */
test('① 功能性滤效那套：面板码不再写死，由调用方传入', () => {
  assert.ok(sheet.includes("panelCode: { type: String, default: 'RD_FILTER_EFF' }"), '缺 panelCode prop')
  assert.ok(!sheet.includes("panelCode: 'RD_FILTER_EFF', columns: changed"), 'saveColumnPrefs 不能写死面板码')
  assert.ok(sheet.includes('panelCode: props.panelCode'), '保存要用 props.panelCode')
  assert.ok(list.includes(':panel-code="panelCode"'), 'PanelxList 要把当前面板码传进去')
})

test('② 动态样品列的显隐开关两套字段编辑都要禁用（可改别名、不可隐藏）', () => {
  assert.ok(sheet.includes(':disabled="row.dynamic"'), '功能性滤效那套要禁用')
  assert.ok(panels.includes(':disabled="row.dynamic"'), '配置驱动那套也要禁用')
  assert.ok(panels.includes('dynamic: isDynamicSampleKey(key)'), '配置驱动那套要标出动态样品列')
  assert.ok(panels.includes("from '@core/sheet/sampleCols.js'"), '要引入 isDynamicSampleKey')
})

test('③ 别名输入框在两套里都可编辑（不 disabled、不 readonly）', () => {
  for (const [name, src] of [['DataRecordSheet', sheet], ['RecordSheetPanels', panels]]) {
    const at = src.indexOf('class="fe-alias"')
    assert.ok(at > 0, name + ' 缺别名输入框')
    const block = src.slice(Math.max(0, at - 400), at)
    assert.ok(!/disabled|readonly/.test(block), name + ' 的别名输入框不能禁用/只读')
  }
})
