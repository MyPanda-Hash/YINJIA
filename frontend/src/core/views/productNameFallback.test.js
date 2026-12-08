import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL('../../../../' + p, import.meta.url), 'utf8')
const lookup = read('backend/src/main/java/com/yinjia/mes/service/SpecNameLookup.java')
const devTask = read('backend/src/main/java/com/yinjia/mes/service/DevTaskService.java')
const query = read('backend/src/main/java/com/yinjia/mes/service/QueryService.java')

/**
 * 2026-12-08：产品名称的显示层回退要在**三处**都生效（流程清单 / 产品文件列表 / 产品搜索）。
 * 这组断言钉住后两处的接线，避免「只改了一处、另两处还是空列」。
 */
test('① 回退查询只认已归档规格书，且只读不写', () => {
  assert.ok(lookup.includes('rd_spec_doc_head'), '回退来源必须是规格书头表')
  assert.ok(lookup.includes("ISNULL(ss.archived,'N') = 'Y'"), '只认已归档（草稿/审批中不算）')
  assert.ok(lookup.includes("ISNULL(ss.canceled,'N') <> 'Y'"), '作废的不算')
  assert.ok(!lookup.includes('UPDATE '), '回退只查，不许写库')
})

test('② 产品文件列表：产品信息表当前名称 → 分发快照 → 规格书名称，三级回退', () => {
  assert.ok(devTask.includes('SpecNameLookup.productInfoNames'), '缺「产品信息表当前名称」这一档')
  assert.ok(devTask.includes('SpecNameLookup.archivedByProduct'), '缺「规格书名称」兜底')
  const i = devTask.indexOf('String current = SpecNameLookup.resolve(prodNames, productCode)')
  assert.ok(i > 0, '板行的名称回退没接上')
  const after = devTask.slice(i, i + 300)
  assert.ok(after.includes('specNames'), '产品信息表/分发都没有名称时要落到规格书名称')
})

test('③ 产品搜索列表：只对 RD_PROD_INFO 回退，其它面板不受影响', () => {
  const i = query.indexOf('"RD_PROD_INFO".equals(def.code())')
  assert.ok(i > 0, '产品搜索的列表没接回退')
  const body = query.slice(i, i + 600)
  assert.ok(body.includes('SpecNameLookup.archivedByProduct'), '回退来源要用统一口径')
  assert.ok(query.includes('out.put("list", rows)'), '回退结果要写回返回体的 list（rows 而不是重新 loadDocs）')
})
