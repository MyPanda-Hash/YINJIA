/**
 * sampleL2Backfill.test.js — 外部开发样品申请单「二级签核也能改配方」(用户口径 2026-11-11)
 *
 * 【用户原话】表格第 1 行：「样品-开发外部 | 二级签核无法修改配方 | 需要修改配方 | 未解决」
 *   以及追问「二级改配方要不要留原值→新值的 diff」→ 用户答：**「留」**。
 *
 * 【改动前的真实机制】
 *   · `ButtonService.applyL1Backfill` 的白名单 `{配方及工艺要求, 组装要求, 性能要求}` **只在
 *     approveApproval 里被调用一次**，而那次调用点在「一级通过 → 转待二级」的 return 之前；
 *   · 走二级（node=2）的那条分支从不调它 ⇒ 二级审批人即使提交了回填载荷也被静默丢弃；
 *   · 前端 `openSampleL1` 的触发条件是 `单据状态 === '审批中'`，待二级审批时**弹窗根本打不开**。
 *
 * 【本次口径】
 *   ① 二级节点也走同一份白名单回填（同一函数同一 DB 约束，不另写一套）；
 *   ② 留痕词区分 `L1_BACKFILL` / `L2_BACKFILL`，且**记录原值→新值**（用户明确要 diff）；
 *   ③ 前端：待二级审批也能打开回填弹窗，标题按节点切换。
 *
 * 单测跑不了运行时，按仓库既有做法读源码钉住（同 permWordDrift.test.js）。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const ROOT = new URL('../../../', import.meta.url) // frontend/
const read = (rel) => readFileSync(new URL(rel, ROOT), 'utf8')

const btn = read('../backend/src/main/java/com/yinjia/mes/service/ButtonService.java')
const panelx = read('src/core/views/PanelxList.vue')

test('① 回填不再写死 node=1("一级")——接口要能表达二级', () => {
  // 改前:applyL1Backfill(def, no, formData) 无节点参数
  const at = btn.indexOf('private void applySampleBackfill(')
  assert.ok(at > 0, '找不到 applySampleBackfill（可能被改名，需同步本测试）')
  const sig = btn.slice(at, btn.indexOf('{', at))
  assert.match(sig, /int\s+node|nodeNo|node_no/,
    '回填方法必须接收节点号，否则二级无法复用（现在只在一级调用点被调）')
})

test('② 二级节点也调用回填(这是"二级签核能改配方"的唯一落点)', () => {
  // 找 approveApproval 里 node==2 的处理段
  const twoLevel = btn.indexOf('approve_node = 2')
  assert.ok(twoLevel > 0, '找不到一级通过转二级的 UPDATE')
  // 二级审批通过的处理:留痕是 recordApproval(..., "APPROVE", "APPROVED", opinion, 2)(node=2),
  // 不是 "APPROVE_L2" 这个词(实测全库无此词,第一版断言写错)。
  const l2At = btn.indexOf('recordApproval(def.code(), no, "APPROVE", "APPROVED", opinion, 2)')
  assert.ok(l2At > 0, '找不到二级审批通过留痕(node=2)')
  const before = btn.slice(Math.max(0, l2At - 2500), l2At)
  assert.match(before, /applySampleBackfill|applyL1Backfill/,
    '二级审批通过前必须调用回填（否则二级改的配方被静默丢弃）')
})

test('③ 留痕区分 L1_BACKFILL / L2_BACKFILL', () => {
  assert.match(btn, /L1_BACKFILL/, '一级回填留痕词丢了')
  assert.match(btn, /L2_BACKFILL/, '缺二级回填留痕词（审批情况里分不清是哪一级改的）')
})

test('④ 回填要记原值→新值(用户 2026-11-11 明确答"留" diff)', () => {
  const at = btn.indexOf('private void applySampleBackfill(')
  const fnAt = at > 0 ? at : btn.indexOf('private void applySampleBackfill(')
  assert.ok(fnAt > 0, '找不到回填方法')
  const body = btn.slice(fnAt, fnAt + 4000)
  // 必须先查旧值再写
  assert.match(body, /SELECT[\s\S]{0,200}FROM\s+"?\s*\+?\s*def\.lineTable|SELECT[\s\S]{0,300}lineTable/,
    '回填方法必须先 SELECT 出旧值（否则无从记 diff）')
  // 留痕文案里要带旧/新
  assert.match(body, /old|原值|旧值/i, '留痕里没有旧值')
  assert.match(body, /new|新值/i, '留痕里没有新值')
})

test('外部开发样品单回填后一次通过，仍可处理已在二级的历史单', () => {
  const dlgAt = panelx.indexOf('v-model="sampleL1Visible"')
  assert.ok(dlgAt > 0)
  const dialog = panelx.slice(dlgAt, panelx.indexOf('</el-dialog>', dlgAt))
  assert.match(dialog, /tt\('审批通过'\)/)
  assert.doesNotMatch(dialog, /二级审批人|转二级|管理员（固定）/)
  assert.match(panelx, /openSampleL1\(target, target\.status === '待二级审批' \? 2 : 1\)/)
  assert.match(panelx, /sampleL1Node\.value === 2\s*\? '二级签核 · 回填配方及工艺要求'\s*: '回填配方及工艺要求'/)
})
