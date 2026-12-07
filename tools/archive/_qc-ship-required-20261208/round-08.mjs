const task = await taskSpace(32)
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/QC_ASM_INSP?docNo=ZJ-2026-11-0011', { timeout: 30000 })
await page.waitForTimeout(3500)
const info = await page.evaluate(() => ({
  hash: location.hash,
  doc: document.querySelector('.qr-head-table input')?.value || '',
  stars: [...document.querySelectorAll('.qr-req')].map((el) => (el.closest('th')?.innerText || '').replace(/\s+/g, ' ').trim()),
  thead: [...document.querySelectorAll('.qr-grid thead th')].map((th) => (th.innerText || '').replace(/\s+/g, ' ').trim()),
  foot: [...document.querySelectorAll('.qr-foot-table tbody tr')].map((tr) => (tr.innerText || '').replace(/\s+/g, ' ').trim()),
  rows: [...document.querySelectorAll('.qr-grid tbody tr')].map((tr) => (tr.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 80)),
}))
console.log(JSON.stringify(info, null, 2))
await page.click('div.as-side-btn.primary', { label: '点击保存' })
await page.waitForTimeout(1800)
const blocked = await page.evaluate(() => {
  const box = document.querySelector('.el-message-box')
  return {
    title: box ? (box.querySelector('.el-message-box__title')?.innerText || '').trim() : '',
    items: [...document.querySelectorAll('.el-message-box__message li')].map((li) => (li.innerText || '').trim()),
  }
})
console.log(JSON.stringify({ blocked }, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/qc-ship-required-20261208/asm-blocked.png' })
