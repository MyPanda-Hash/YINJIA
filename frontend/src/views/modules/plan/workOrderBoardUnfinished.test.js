// 工单排产的逐列合计、跨车间统计与日期格操作。
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..')
const read = (path) => readFileSync(resolve(root, path), 'utf8')
const board = read('frontend/src/views/modules/plan/WorkOrderBoard.vue')
const lines = read('frontend/src/views/modules/plan/WorkOrderBoardLines.vue')
const notes = read('frontend/src/views/modules/plan/WorkOrderBoardNotes.vue')
const list = read('frontend/src/views/modules/plan/WorkOrderList.vue')

test('排产只看当前线，打印、日期格和定位不能切回历史任务', () => {
  assert.doesNotMatch(board, /<el-radio-button|scope\.value|onScope\(|行来源 === '本线工序'/)
  assert.match(board, /fetchDayPlan\(\{ 生产线: line \}\)/)
  assert.match(board, /seq !== scheduleSeq \|\| line !== sel\.line/, '切线时丢弃上一条线迟到的响应')
  assert.match(board, /if \(q\.rowid !== undefined\) return rows\.find/, '有行 id 时不可定位到同号其他行')
  const progress = read('frontend/src/views/modules/plan/WorkOrderProgressBoard.vue')
  const action = progress.slice(progress.indexOf('function onStepClick('), progress.indexOf('/** 点检验徽标'))
  assert.match(action, /if \(isFinishedRow\(row\)\) return openRow\(row\)/)
  assert.match(action, /line: rowLine/)
  const finished = progress.slice(progress.indexOf('function isFinishedRow('), progress.indexOf('function metaOf('))
  assert.match(finished, /\['完工', '已完工', '已结案'\]\.includes\(st\)/, '未完工不能被当作完工')
})

test('当前线合计走表格原生表尾，勾选车间独立统计并可清空', () => {
  assert.match(board, /<el-table ref="schedTable"[^>]*show-summary :summary-method="summaryMethod"/)
  assert.match(board, /boardSummary\(params, cell, tt\('合计'\)\)/)
  assert.doesNotMatch(board, /class="wb-(?:total|unf)"/)
  assert.match(board, /<WorkOrderBoardLines v-model:picked-lines="pickedLines"/)
  assert.match(lines, /:model-value="pickedLines.includes\(l.生产线\)"/)
  assert.match(lines, /@change="\(v\) => toggleLine\(l.生产线, v\)"/)
  assert.match(board, /<WorkOrderBoardNotes[^>]*:picked-lines="pickedLines"[^>]*@clear="pickedLines = \[\]"/)
  assert.match(notes, /props.pickedLines.length > 0 \|\| !props.currentLine/)
  assert.match(notes, /workshopSummary\(props.lines, props.pickedLines\)/)
  assert.match(notes, /lineUndone\(line\)/)
  assert.match(notes, /tt\('未完成数量'\)/)
  assert.match(board, /tt\('未完工量'\).*num\(selRemaining\)/)
})

test('历史欠产保留在表尾下方，按当前线净额显示并能悬停查看明细', () => {
  assert.doesNotMatch(board, /wb-short-bar/)
  assert.match(board, /<\/el-table>[\s\S]*<WorkOrderBoardNotes[^>]*:rows="schedRows"/)
  assert.match(notes, /v-if="shortInfo.count" class="wb-total-short" :title="shortTitle"/)
  assert.match(notes, /historyNet\(activeRows.value, props.today\)/)
})

test('日期数量格:整格可点 + 点开自动聚焦(两页同改)', () => {
  for (const [name, src] of [['工单排产', board], ['生产工单', list]]) {
    assert.match(src, /@click="startQtyEdit\(row, [\w.]+\)"/, `${name}:计划格整格可点`)
    assert.match(src, /class="dp-out dp-out-fill"[\s\S]{0,120}@click="startQtyEdit/, `${name}:斜杠格整格可点`)
    assert.match(src, /function focusQtyInput\(\)/, `${name}:必须手动聚焦编辑框`)
    assert.match(src, /document\.querySelector\('\.dp-input input'\)/, `${name}:聚焦兜底要以 DOM 里的编辑框为准`)
    assert.match(src, /async function startQtyEdit\(/, `${name}:startQtyEdit 要先渲染再聚焦(异步)`)
    assert.doesNotMatch(src, /class="dp-input" autofocus/, `${name}:el-input-number 没有 autofocus prop,不能靠它`)
    assert.match(src, /\.dp-plan \{ display: block; width: 100%/, `${name}:日期格撑满单元格(整格是点击热区)`)
  }
})

test('合计与车间提示有英文、日文译名', () => {
  for (const lang of ['en', 'ja']) {
    const dict = read('frontend/src/i18n/locales/' + lang + '.js')
    for (const phrase of ['合计', '全部车间', '所选车间合计', '未完成数量', '清空选择',
      '勾选车间查看所选车间合计，明细表仍按当前生产线合计', '未完成数量按当前工序逐行计算，超报不抵扣其他行']) {
      assert.ok(dict.includes("'" + phrase + "'"), lang + ' 缺译名 ' + phrase)
    }
  }
})

test('报工导出有英文译名', () => {
  const en = read('frontend/src/i18n/locales/en.js')
  for (const phrase of ['导出 Excel（勾选行）', '导出 Excel（全部当前结果）', '请先勾选要导出的行']) {
    assert.ok(en.includes("'" + phrase + "'"), 'en.js 缺译名 ' + phrase)
  }
})

test('工序控制非必填迁移:脚本 + 迁移链 + 两账套自检', () => {
  const sql = read('tools/migrate-route-process-control-optional-20261119.sql')
  assert.match(sql, /SET required = 0/, '必须把 yj_field.required 置 0')
  assert.match(sql, /col_name = N'加工方式'/, '必须按物理列名收窄(不是按 label 拼 SET)')
  assert.match(sql, /label = N'工序控制'/, '必须同时限定显示名')
  assert.ok(read('tools/db-migrations.txt').includes('migrate-route-process-control-optional-20261119.sql'),
    '新脚本必须登记进迁移链 tools/db-migrations.txt')
})
