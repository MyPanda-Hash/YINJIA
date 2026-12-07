const task = await taskSpace(32)
const page = task.page('p1')
await page.click('div.as-side-btn.primary', { label: '点击保存' })
await page.waitForTimeout(2500)
const out = await page.evaluate(() => ({
  hash: location.hash,
  dialog: document.querySelector('.el-message-box')?.innerText?.replace(/\s+/g, ' ').trim() || '',
  toasts: [...document.querySelectorAll('.el-message')].map((m) => (m.innerText || '').replace(/\s+/g, ' ').trim()),
  foot: [...document.querySelectorAll('.qr-foot-table tbody tr')].map((tr) => (tr.innerText || '').replace(/\s+/g, ' ').trim()),
  results: [...document.querySelectorAll('.qr-grid tbody td.c-result')].map((td) => (td.innerText || '').replace(/\s+/g, ' ').trim()),
  status: [...document.querySelectorAll('.as-doc-head, .doc-head, .as-side-status')].map((el) => (el.innerText || '').replace(/\s+/g, ' ').trim()).slice(0, 5),
}))
console.log(JSON.stringify(out, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/qc-ship-required-20261208/saved.png' })
