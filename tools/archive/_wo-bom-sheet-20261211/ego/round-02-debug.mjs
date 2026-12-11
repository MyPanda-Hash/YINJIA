const task = await taskSpace('wo-bom-sheet-20261211')
const page = task.page('p1')
const log = (...a) => console.log(...a)

await page.goto('http://127.0.0.1:8090/#/prod/plan/woBomSheet', { timeout: 40000 })
await page.waitForTimeout(3000)

await page.fill('.wbs-kw input', 'GD-2026-10-0229')
await page.waitForTimeout(300)
const clicked = await page.evaluate(() => {
  const b = [...document.querySelectorAll('.wbs-row button')].find((x) => (x.textContent || '').trim() === '查询')
  if (b) { b.click(); return 'wbs-row' }
  const any = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').trim() === '查询')
  if (any) { any.click(); return 'any' }
  return false
})
log('点了查询:', clicked)
await page.waitForTimeout(3500)

const state = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.wbs-table .el-table__body tbody tr')]
  return {
    keyword: (document.querySelector('.wbs-kw input') || {}).value || '',
    rowCount: rows.length,
    rows: rows.map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.innerText || '').trim())),
    err: (document.querySelector('.wbs-msg-err') || {}).innerText || '',
    ok: (document.querySelector('.wbs-msg-ok') || {}).innerText || '',
    ident: (document.querySelector('.wbs-ident') || {}).innerText || '',
    resourceCalls: performance.getEntriesByType('resource')
      .map((e) => e.name).filter((n) => n.includes('woBomSheet')).slice(-6),
  }
})
log('界面状态:', JSON.stringify(state))

task.finish({ keep: [] })
