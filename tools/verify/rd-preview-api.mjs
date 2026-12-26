/** 只读联调。设置 RD_PREVIEW_TOKEN，默认连接本机隔离服务，输出仅含面板编码及数量。 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolvePreviewOwnerKey, isFullPreviewPanel } from '../../frontend/src/core/panel/docPreview.js'
import { useApprovalPreview } from '../../frontend/src/core/views/useApprovalPreview.js'
import { fetchPreviewTarget } from '../../frontend/src/core/panel/docFocus.js'

const port = Number(process.env.RD_PREVIEW_PORT || 18092)
const token = process.env.RD_PREVIEW_TOKEN
assert.ok(token, 'RD_PREVIEW_TOKEN 未设置')
async function api(path, params) {
  const res = await fetch('http://127.0.0.1:' + port + '/api/px/' + path, {
    method: params ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  })
  const body = await res.json()
  if (body.code !== 200) throw Error(body.message?.slice(-160))
  return body.data
}
const queryPreview = req => api('queryFormDataList', req)
const menus = readFileSync(new URL('../../frontend/src/business/menus.js', import.meta.url), 'utf8')
const panels = new Set([...menus.matchAll(/path: '\/panelx\/list\/(RD_\w+)'/g)].map(m => m[1]).filter(isFullPreviewPanel))
assert.ok(panels.has('RD_INSP_PLAN'))
for (const panelCode of panels) {
  try {
    const cfg = await api('getPanelConfig?panelCode=' + panelCode)
    const fields = cfg.dataSchema.fields
    const ownerKey = resolvePreviewOwnerKey(fields)
    const page = useApprovalPreview({ panelCode, fields, ownerKey, queryPreview }, assert.fail)
    await page.open()
    if (page.legacy.value) throw Error('未返回预览分组')
    await page.setScope('all')
    const all = page.result.value
    const base = await queryPreview({ panelCode, countOnly: true })
    assert.equal(all.totalSize, base.totalSize)
    assert.equal(all.totalSize, all.scopeCounts.全部)
    assert.equal(all.totalSize, all.statusCounts.全部)
    assert.equal(all.totalSize, page.treeNodes.value.slice(1).reduce((n, item) => n + item.count, 0))
    assert.ok(all.list.length <= 20)
    await page.setScope('mine')
    assert.equal(page.result.value.totalSize, all.scopeCounts.我的)
    await page.setScope('all')
    if (all.totalSize > 1) {
      await page.setSize(1)
      await page.load(2)
      assert.equal(page.result.value.list[0].编号, all.list[1].编号)
      await page.setSize(20)
    }
    if (page.config.value.dateField) {
      page.draft.value.dateRange = ['2000-01-01', '2099-12-31']
      await page.search()
      assert.ok(page.result.value.totalSize <= all.totalSize)
      await page.resetFilter()
    }
    if (all.list.length) {
      const row = all.list.at(-1)
      const status = row.单据状态
      await page.pickTree(status)
      assert.equal(page.result.value.totalSize, all.statusCounts[status])
      assert.deepEqual(page.result.value.statusCounts, all.statusCounts)
      assert.ok(page.result.value.list.every(r => r.单据状态 === status))
      await page.pickTree('')
      page.draft.value.keyword = row.单据编号 || row.编号
      await page.search()
      assert.ok(page.result.value.list.some(r => r.编号 === row.编号))
      assert.equal((await fetchPreviewTarget(queryPreview, panelCode, row.编号))?.编号, row.编号)
    }
    console.log(panelCode, all.totalSize, ownerKey)
  } catch (e) {
    console.error(panelCode, e.message)
    process.exitCode = 1
  }
}
