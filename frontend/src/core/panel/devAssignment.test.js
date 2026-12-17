import test from 'node:test'
import assert from 'node:assert/strict'
import { devAssignmentRows } from './devAssignment.js'

test('首次分发出货检验计划表预选崔晓云，其他三份文件沿用原分工', () => {
  const rows = devAssignmentRows(undefined, 'leader')
  assert.deepEqual(rows.map(r => [r.panel, r.owner]), [
    ['RD_SPEC_DOC', 'leader'], ['RD_MOLD_PROC', 'liulei'],
    ['RD_ASM_PROC', 'chaishanyin'], ['RD_INSP_PLAN', 'cxy'],
  ])
})

test('已分发的账号优先，取消改选后再次打开不串单', () => {
  const assigns = { RD_INSP_PLAN: 'fengmin' }
  const plan = a => devAssignmentRows(a).find(r => r.panel === 'RD_INSP_PLAN')
  const row = plan(assigns)
  assert.equal(row.owner, 'fengmin')
  row.owner = 'other'
  assert.equal(plan(assigns).owner, 'fengmin')
  assert.equal(plan({ RD_INSP_PLAN: '' }).owner, 'cxy')
})
