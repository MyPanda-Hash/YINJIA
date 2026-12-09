// round-05:电脑端「混料记录」:两条记录(第 1/2 锅)、配料批次号、纸面 17 列
const task = await taskSpace('mix-batch-20261209')
const page = await task.newPage()
await page.goto('http://localhost:5173/#/panelx/list/WO_MIXING_LIST', { timeout: 30000 })
await page.waitForTimeout(3500)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }

const out = {}
out.list = await page.evaluate(() => ({
  cards: [...document.querySelectorAll('.mr-doc')].slice(0, 6).map((c) => (c.innerText || '').replace(/\s+/g, ' ').trim()),
  picked: (document.querySelector('.mr-picked') || {}).innerText || '',
}))
// 选第一条(最新的 2026120902)
await page.evaluate(() => { const c = document.querySelector('.mr-doc'); if (c) c.click() })
await page.waitForTimeout(2500)
out.sheet1 = await page.evaluate(() => ({
  heads: [...document.querySelectorAll('.mr-sheet th')].map((t) => (t.textContent || '').trim()),
  rows: [...document.querySelectorAll('.mr-sheet tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').trim())),
  picked: (document.querySelector('.mr-picked') || {}).innerText || '',
}))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-mix-batch-20261209/round-05-a.png', fullPage: true })

// 选第二条(第 1 锅)
await page.evaluate(() => { const cs = document.querySelectorAll('.mr-doc'); if (cs[1]) cs[1].click() })
await page.waitForTimeout(2500)
out.sheet2 = await page.evaluate(() => ({
  rows: [...document.querySelectorAll('.mr-sheet tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').trim())),
  picked: (document.querySelector('.mr-picked') || {}).innerText || '',
}))
console.log(JSON.stringify(out, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-mix-batch-20261209/round-05-b.png', fullPage: true })
await task.finish({ keep: [] })
