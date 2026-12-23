import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { localRdDraft, isRdEditPanel, editTarget, copyRdInputs } from './productDraft.js'

const view = readFileSync(new URL('./PanelxList.vue', import.meta.url), 'utf8')

test('仅两张研发文书使用独立本地纸面，进入/新增不调用保存、不复用列表草稿', () => {
  for (const code of ['RD_APPROVAL', 'RD_PROD_INFO']) {
    assert.equal(isRdEditPanel(code), true)
    const a = localRdDraft('2026-12-23')
    const b = localRdDraft('2026-12-23')
    a.detail.items.push({ 物料编号: 'A' })
    assert.deepEqual(b.detail.items, [])
    assert.equal(b.编号, '')
    assert.equal(b.单据编号, '')
    assert.equal(editTarget(code, b), null)
  }
  assert.equal(isRdEditPanel('RD_PLAN'), false)
  assert.doesNotMatch(view, /reusableBlankDraft|autoDraftOnEnter/)
  const entry = view.slice(view.indexOf('function openInitialPaper('), view.indexOf('// ============ 未保存离开守卫'))
  assert.match(entry, /newRdPaper\(\)/)
  assert.doesNotMatch(entry, /callButton|directAdd/)
  assert.match(view, /return guardPageAction\(newRdPaper\)/)
})
test('指定单号、回切页签、查询时不切换到空白纸面', () => {
  assert.match(view, /rdEntry === code/)
  assert.match(view, /focused \|\| docQueryNo.value \|\| condition._docNo \|\| tabDraftStash.has\(code\)/)
  assert.match(view, /openInitialPaper\(loadCode, focus\)/)
})
test('编辑冲突副本保留未保存输入，剥离原单主键、版本、附件和签名', () => {
  const row = { 编号: 'PI-1', 单据编号: 'PI-1', __editRevision: 4, 产品名称: 'X', 审核: 'B', 附件1: 'x.pdf',
    detail: { items: [{ id: 23, 单据编号: 'PI-1', 数量: 100 }] } }
  const draft = copyRdInputs(row, localRdDraft('2026-12-23'), ['附件1'])
  assert.equal(draft.编号, '')
  assert.equal(draft.产品名称, 'X')
  for (const key of ['__editRevision', '审核', '附件1']) assert.equal(key in draft, false)
  assert.deepEqual(draft.detail.items, [{ 数量: 100 }])
  assert.equal(row.detail.items[0].id, 23)
})
