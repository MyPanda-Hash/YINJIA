const task = await taskSpace(32)
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/QC_ASM_INSP?docNo=ZJ-2026-11-0007', { timeout: 30000 })
await page.waitForTimeout(4000)
const info = await page.evaluate(() => ({
  hash: location.hash,
  docText: (document.querySelector('.qr-head-table')?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 120),
  sideBtns: [...document.querySelectorAll('.as-side-btn')].map((el) => (el.innerText || '').replace(/\s+/g, ' ').trim()),
  statusChip: [...document.querySelectorAll('.as-doc-status, .as-status, .doc-status, .as-side-status')].map((el) => (el.innerText || '').replace(/\s+/g, ' ').trim()),
  bodyText: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 300),
}))
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/qc-ship-required-20261208/asm-0007.png' })
