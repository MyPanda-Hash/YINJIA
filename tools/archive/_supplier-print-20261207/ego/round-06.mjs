const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
try { await page.cdp('Network.setCacheDisabled', { cacheDisabled: true }) } catch (e) { console.log('cache disable skip: ' + e.message) }
await page.goto('http://127.0.0.1:8091/?_r=' + Date.now() + '#/panelx/list/SUPPLIER_PU_ORDER', { timeout: 30000 })
await page.waitForTimeout(7000)
console.log(JSON.stringify(await page.evaluate(() => ({
  scripts: [...document.scripts].map((s) => s.src).filter(Boolean),
  dateInputs: [...document.querySelectorAll('.dsr-date input')].map((i) => i.value),
  rail: (document.querySelector('.doc-select-rail')?.innerText || '').replace(/\s+/g, ' ').slice(0, 180),
})), null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/_supplier-print-20261207/round-06.png' })
