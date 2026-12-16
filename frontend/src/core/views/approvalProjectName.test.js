import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { approvalSheetCfg } from './docSheetConfigs.js'

const read = (p) => readFileSync(fileURLToPath(new URL('../../../../' + p, import.meta.url)), 'utf8')
const svc = read('backend/src/main/java/com/yinjia/mes/service/RdProjectFlowService.java')
const page = read('frontend/src/views/rd/ProjectFlow.vue')
const cfg = read('frontend/src/core/views/docSheetConfigs.js')

/**
 * 2026-12-12 用户口径：
 *   ① 「在客户名和立项背景之间加一栏：项目名称」；
 *   ② 「项目进度查询的项目名称改为对应引用」（不再取实施计划名称/机型）；
 *   ③ 「在项目进度查询再加一列客户名，也是对应引用」。
 */
const sheet = approvalSheetCfg

test('① 立项申请表：客户名 → 项目名称 → 立项背景，序号一~九连续', () => {
  const labels = sheet.rows.map((r) => r.label)
  assert.equal(labels[0], '客户名')
  assert.equal(labels[1], '项目名称', '项目名称必须紧跟客户名')
  assert.equal(labels[2], '立项背景')
  assert.deepEqual(sheet.rows.map((r) => r.num), ['一', '二', '三', '四', '五', '六', '七', '八', '九'])
  const cell = sheet.rows.find((r) => r.label === '项目名称')
  assert.equal(cell.kind, 'textarea', '项目名称超出一行后自动换行')
  assert.equal(cell.max, 200)
})

test('② 项目进度查询：项目名称直接取立项的 [项目名称]，不再用实施计划/机型兜底', () => {
  assert.match(svc, /ISNULL\(\[项目名称\],N''\) AS projectName/)
  assert.ok(!svc.includes('SELECT TOP 1 p.[项目名称] FROM rd_plan p'), '不得再从实施计划兜底')
  assert.ok(!svc.includes("ISNULL([机型及应用位置],N'') AS projectName"), '不得再拿机型当项目名')
  assert.match(svc, /OR ISNULL\(\[项目名称\],N''\) LIKE \?/, '关键字要能按项目名称命中')
  assert.match(svc, /kwArr\(kw, 5\)/, '占位符个数要与 5 个 LIKE 对齐')
})

test('③ 项目进度查询：新增「客户名」列，空值统一显示「/」', () => {
  assert.ok(page.includes("tt('客户名')"), '缺客户名列')
  assert.ok(page.includes("row.projectName || '/'"), '项目名称空值应显示 /')
  assert.ok(page.includes("row.customer || '/'"), '客户名空值应显示 /')
  assert.ok(!page.includes('row.customer }}'), '客户名不能再拼在项目名称后面')
})

test('④ 迁移：列 + 元数据脚本存在且已登记（部署必须跑到）', () => {
  const mig = read('tools/migrate-approval-project-name-20261212.sql')
  assert.ok(mig.includes("ALTER TABLE dbo.rd_approval ADD [项目名称]"), '要加列')
  assert.ok(mig.includes("VALUES ('RD_APPROVAL', N'项目名称'"), '要登记 yj_field')
  const reg = read('tools/db-migrations.txt')
  assert.ok(reg.includes('migrate-approval-project-name-20261212.sql'), '迁移清单要登记，否则部署不会执行')
})
