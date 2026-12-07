const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
try { await page.cdp('Network.setCacheDisabled', { cacheDisabled: true }) } catch (e) {}
await page.goto('http://127.0.0.1:8091/?_r=' + Date.now() + '#/panelx/list/SUPPLIER_PU_ORDER', { timeout: 30000 })
await page.waitForTimeout(7000)
await page.click('.tb-caret', { label: 'open print dropdown' })
await page.waitForTimeout(900)
console.log(JSON.stringify(await page.evaluate(() => ({
  scripts: [...document.scripts].map((s) => s.src).filter(Boolean),
  dateInputs: [...document.querySelectorAll('.dsr-date input')].map((i) => i.value),
  menu: (document.querySelector('.tb-menu')?.innerText || '').replace(/\s+/g, ' ').trim(),
  items: [...document.querySelectorAll('.tb-menu .ctx-item')].map((el) => (el.textContent || '').trim()),
})), null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/_supplier-print-20261207/round-12.png' })
