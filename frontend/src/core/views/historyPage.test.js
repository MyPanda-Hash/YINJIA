import test from 'node:test'
import assert from 'node:assert/strict'
import { reactive, nextTick, effectScope } from 'vue'
import { historyOpinion, historyPage, useHistoryPage } from './historyPage.js'
import en from '../../i18n/locales/en.js'
import ja from '../../i18n/locales/ja.js'

test('审批情况按时间倒序翻页，保留同一时刻的不同结果，原数组顺序不变', () => {
  const rows = Array.from({ length: 21 }, (_, i) => ({ action: 'REJECT', result: 'REJECTED', i }))
  rows[20] = { action: '撤回审批', result: 'FAILED', i: 20 }
  const pages = [1, 2, 3].map(n => historyPage({ code: 200, data: rows }, n, 10))
  assert.equal(pages[0].records[0].result, 'FAILED')
  assert.equal(pages[0].records[1].result, 'REJECTED')
  assert.equal(pages[2].records.length, 1)
  assert.deepEqual(pages.flatMap(p => p.records), rows.slice().reverse())
  assert.equal(rows[0].i, 0)
})

test('修改记录不重复分页，失败尝试与快照同页，旧接口的字符串和对象均保留', () => {
  const denied = { action: '撤回删除申请', operator: 'reader', result: 'FAILED', opinion: '没有操作权限' }
  const changes = [{ kind: '变化', label: '数量', old: 0, new: 1 }]
  const snapshot = { changes: JSON.stringify(changes), changeMeta: { addedRows: 1 }, applyAt: '2026-12-25' }
  const records = [denied, snapshot]
  const page = historyPage({ records, total: 12 }, 2, 10)
  assert.equal(page.total, 12)
  assert.equal(page.records[0], denied)
  assert.equal(page.records[1].snapshot, true)
  assert.deepEqual(page.records[1].changes, changes)
  assert.equal(page.records[1].changeMeta.addedRows, 1)
  assert.equal(page.records[1].createTime, snapshot.applyAt)
  assert.equal(historyPage({ records }, 1, 10).total, 2)
  assert.throws(() => historyPage({ code: 403, message: '无权查看' }, 1, 10), /无权查看/)
})

test('仅固定失败原因走翻译，保留意见、单号及其他业务事实原文', () => {
  for (const { biz } of [en, ja]) {
    for (const opinion of ['没有操作权限', '业务校验未通过', '服务异常']) {
      assert.ok(biz[opinion])
      assert.equal(historyOpinion({ result: 'FAILED', opinion }, k => biz[k]), biz[opinion])
    }
    for (const word of ['申请删除', '撤回删除申请', '修改详情', '操作失败', '删除审批通过', '删除审批驳回']) assert.ok(biz[word], word)
  }
  for (const row of [{ opinion: '没有操作权限', result: 'REJECTED' }, { opinion: 'PI-001 已归档', result: 'FAILED' }]) {
    assert.equal(historyOpinion(row, () => assert.fail()), row.opinion)
  }
})

test('切单、关闭时舍弃迟到的响应，重新打开从第一页刷新', async () => {
  const props = reactive({ modelValue: true, formNo: 'A', panelCode: 'RD_PROD_INFO' })
  const pending = []
  const scope = effectScope()
  const view = scope.run(() => useHistoryPage(props, params => new Promise(resolve => pending.push({ params, resolve }))))
  props.formNo = 'B'
  await nextTick()
  pending[1].resolve({ records: [{ action: '申请删除' }], total: 11 })
  await nextTick()
  pending[0].resolve({ records: [] })
  await nextTick()
  assert.equal(view.total.value, 11)
  const request = view.load(2)
  assert.deepEqual(pending[2].params, { pageNo: 2, pageSize: 10 })
  props.modelValue = false
  await nextTick()
  pending[2].resolve({ records: [{ action: '修改单据' }], total: 11 })
  await request
  assert.deepEqual(view.records.value, [])
  props.modelValue = true
  await nextTick()
  assert.equal(pending[3].params.pageNo, 1)
  scope.stop()
})
