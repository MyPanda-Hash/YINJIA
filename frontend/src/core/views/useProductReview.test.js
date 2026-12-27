import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { useProductReview } from './useProductReview.js'

test('从搜索定位的非首页单据签核后，只回读原单，再刷新分发资格', async () => {
  const calls = []
  const { refreshProductReview, devDispatch } = useProductReview({
    currentNo: () => 'PI-127',
    readState: async no => { calls.push(no); return { productCode: 'D-18', canAssign: true } },
    refresh: async target => { calls.push(target); return true },
    warn: assert.fail,
  })
  await refreshProductReview('PI-127')
  assert.deepEqual(calls, [{ panelCode: 'RD_PROD_INFO', docNo: 'PI-127' }, 'PI-127'])
  assert.equal(devDispatch.canAssign, true)
  assert.equal(devDispatch.productCode, 'D-18')
  await refreshProductReview('PI-001')
  assert.equal(calls.length, 2)
})

test('用户已换单时，迟到的二级审批人和分发资格不会覆盖新单', async () => {
  let no = 'PI-1'
  const first = Promise.withResolvers()
  const state = useProductReview({
    currentNo: () => no,
    readState: n => n === 'PI-1' ? first.promise : { productCode: 'B' },
  })
  const running = state.loadDevDispatchState()
  no = 'PI-2'
  await state.loadDevDispatchState()
  first.resolve({ productCode: 'A', isL2Approver: true, canAssign: true })
  await running
  assert.equal(state.devDispatch.productCode, 'B')
  assert.equal(state.devDispatch.isL2, false)
  assert.equal(state.devDispatch.canAssign, false)
})

test('签核成功后回读报错只提示刷新，不重试审批或改选第一行', async () => {
  let warned = 0
  const state = useProductReview({
    currentNo: () => 'PI-2', refresh: async () => { throw new Error('offline') },
    readState: assert.fail, warn: () => warned++,
  })
  await state.refreshProductReview('PI-2')
  assert.equal(warned, 1)
})

test('产品只在一级选人，二级按选定身份确认并使用冻结的单号，分发后也保持这张单', () => {
  const src = readFileSync(new URL('PanelxList.vue', import.meta.url), 'utf8')
  assert.match(src, /target.panel === 'RD_PROD_INFO' && target.status === '审批中'\)/)
  assert.match(src, /productSecondStage.value \? user.isAdmin === true \|\| l2ApproverNow.value/)
  for (const no of ['l2PickTarget.value.no', 'target.no', 'devAssignDocNo.value']) {
    assert.ok(src.includes('await refreshProductReview(' + no + ')'))
  }
})
