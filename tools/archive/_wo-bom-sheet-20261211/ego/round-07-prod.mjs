const task = await taskSpace('wo-bom-sheet-20261211')
const page = task.page('p1')
const log = (...a) => console.log(...a)

async function normalWin() {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await page.waitForTimeout(500)
  } catch (e) { log('restore skip: ' + e.message) }
}

await page.goto('http://127.0.0.1:8090/#/prod/plan/woBomSheet', { timeout: 40000 })
await page.waitForTimeout(3000)
await normalWin()
log('当前工厂 =', await page.evaluate(() => (document.querySelector('.factory-name') || {}).innerText || ''))

await page.fill('.wbs-kw input', 'GD-2026-10-0229')
await page.waitForTimeout(200)
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.wbs-row button')].find((x) => (x.textContent || '').trim() === '查询')
  if (b) b.click()
})
await page.waitForTimeout(3000)
const list = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.wbs-table .el-table__body tbody tr')]
  return {
    rowCount: rows.length,
    rows: rows.map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.innerText || '').replace(/\s+/g, ' ').trim())),
    ok: (document.querySelector('.wbs-msg-ok') || {}).innerText || '',
  }
})
log('正式库行列表:', JSON.stringify(list))
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-bom-sheet-20261211/round-07-prod-lines.png' })

// 选第 1 行(C-95-43 #1)
await page.evaluate(() => {
  const tr = [...document.querySelectorAll('.wbs-table .el-table__body tbody tr')][0]
  if (tr) tr.click()
})
await page.waitForTimeout(2500)
const asm = await page.evaluate(() => {
  const paper = document.querySelector('.wbs-paper')
  if (!paper) return null
  return {
    title: (paper.querySelector('.wbs-t') || {}).innerText || '',
    head: [...paper.querySelectorAll('.wbs-head .f')].map((f) => (f.innerText || '').replace(/\s+/g, ' ').trim()),
    cap: ((paper.querySelector('tr.wbs-cap') || {}).innerText || '').replace(/\s+/g, ' ').trim(),
    ths: [...paper.querySelectorAll('table.wbs-tb thead th')].map((t) => (t.innerText || '').trim()),
    body: [...paper.querySelectorAll('table.wbs-tb tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.innerText || '').trim())),
    printDisabled: !!document.querySelector('.wbs-print')?.disabled,
    ident: ((document.querySelector('.wbs-ident') || {}).innerText || '').replace(/\s+/g, ' ').trim(),
  }
})
log('正式库组装预览:', JSON.stringify(asm))
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-bom-sheet-20261211/round-07-prod-asm.png' })

await page.evaluate(() => {
  const tab = [...document.querySelectorAll('.wbs-tabs .el-tabs__item')].find((t) => (t.innerText || '').trim() === '混料')
  if (tab) tab.click()
})
await page.waitForTimeout(3000)
const mix = await page.evaluate(() => {
  const paper = document.querySelector('.wbs-paper')
  if (!paper) return null
  return {
    title: (paper.querySelector('.wbs-t') || {}).innerText || '',
    head: [...paper.querySelectorAll('.wbs-head .f')].map((f) => (f.innerText || '').replace(/\s+/g, ' ').trim()),
    cap: ((paper.querySelector('tr.wbs-cap') || {}).innerText || '').replace(/\s+/g, ' ').trim(),
    ths: [...paper.querySelectorAll('table.wbs-tb thead th')].map((t) => (t.innerText || '').trim()),
    body: [...paper.querySelectorAll('table.wbs-tb tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.innerText || '').trim())),
    semi: (document.querySelector('.wbs-semi input') || {}).value || '',
    printDisabled: !!document.querySelector('.wbs-print')?.disabled,
    hint: ((document.querySelector('.wbs-hint') || {}).innerText || '').trim(),
  }
})
log('正式库混料预览:', JSON.stringify(mix))
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-bom-sheet-20261211/round-07-prod-mix.png' })

task.finish({ keep: [] })
