const task = await useTaskSpace('qc-catalog-approved-blue-20261226')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/QC_SELF_CATALOG', { timeout: 30000 })
await page.waitForSelector('.catalog-sheet .cs-table', { timeout: 20000 })
await page.waitForTimeout(2000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
const state = await page.evaluate(() => ({
  url: location.href,
  hash: location.hash,
  title: document.querySelector('.cs-title')?.textContent?.trim(),
  rows: [...document.querySelectorAll('.catalog-sheet tbody tr')].slice(0, 12).map((tr) => ({
    text: (tr.innerText || '').replace(/\s+/g, ' ').slice(0, 240),
    approved: [...tr.querySelectorAll('.cs-no-text')].map((el) => ({
      text: (el.textContent || '').trim(),
      cls: el.className,
      color: getComputedStyle(el).color,
      weight: getComputedStyle(el).fontWeight,
    })),
  })),
}))
console.log(JSON.stringify(state, null, 2))
const path = await page.screenshot({ path: 'C:/Users/Lenovo/ego/qc-catalog-approved-blue-20261226/qc-self-catalog-blue.png' })
console.log('SHOT=' + path)
