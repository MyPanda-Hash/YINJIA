/**
 * qcCatalogApprovedBlue.test.js — 待检验目录（外购/自制共用纸面）单号已审核显示蓝色(2026-12-26)
 *
 * 用户口径:「对应的单据已审核后改成蓝色，未审核正常」
 * 钉住:
 *   ① 审批事实由后端 InspectionCatalogRows.fillApprovals 给出:
 *      检验单已审核(QC_INSP/自制IJ)与 检验数据记录已审核(QC_INSP_REC/QC_SELF_INSP_REC);
 *   ② QcCatalogSheet 两列单号在已审核且未作废时加 .is-approved —— 颜色必须是蓝色 #1f5fa8,
 *      不再是远端上一版的绿色 #1a7f37;未审核保持默认色(不加类);
 *   ③ 不改审批判定、跳转、行操作与作废红标。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const sheet = read('./QcCatalogSheet.vue')
const rows = read('../../../../backend/src/main/java/com/yinjia/mes/service/InspectionCatalogRows.java')

test('① 前端:已审核单号显示蓝色,未审核默认色', () => {
  assert.match(sheet, /\.cs-no-text\.is-approved \{ color: #1f5fa8; font-weight: 600; \}/,
    '已审核单号为蓝色 #1f5fa8 加粗')
  assert.doesNotMatch(sheet, /\.cs-no-text\.is-approved \{[^}]*#1a7f37/, '已审核单号不再是绿色')
  assert.match(sheet, /INSP_APPROVED: '检验单已审核'/, '检验单已审核标记键')
  assert.match(sheet, /REC_APPROVED: '检验数据记录已审核'/, '检验数据记录已审核标记键')
  assert.match(sheet,
    /class="cs-no-text" :class="\{ 'is-approved': row\[K\.INSP_APPROVED\] === true && !isDeadInsp\(row\) \}"[\s\S]{0,120}?inspectionLabel\(row\)/,
    '检验单号按已审核且未作废变蓝')
  assert.match(sheet,
    /class="cs-no-text" :class="\{ 'is-approved': row\[K\.REC_APPROVED\] === true && !isDeadRec\(row\) \}"[\s\S]{0,80}?\{\{ row\[K\.REC\] \}\}/,
    '检验数据记录单号按已审核且未作废变蓝')
})

test('② 后端已提供两个审批事实标记(本次未改判定)', () => {
  assert.match(rows, /static void fillApprovals\(/, '审计事实填充入口存在')
  assert.match(rows, /row\.put\("检验单已审核", inspections\.contains\(text\(row\.get\("检验单号"\)\)\)\)/,
    '检验单已审核布尔值')
  assert.match(rows, /row\.put\("检验数据记录已审核", reports\.contains\(text\(row\.get\("检验数据记录单号"\)\)\)\)/,
    '检验数据记录已审核布尔值')
})
