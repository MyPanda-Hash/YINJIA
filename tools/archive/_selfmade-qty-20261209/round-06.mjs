const task = await taskSpace('selfmade-qty-20261209')
const page = task.page('p2')
await page.goto('http://127.0.0.1:8090/?_ts=' + Date.now() + '#/rd/selfmadeEntry', { timeout: 60000 })
await page.waitForTimeout(4000)
const s = await page.evaluate(() => ({
  hash: location.hash,
  ths: [...document.querySelectorAll('.sme-table th')].map((t) => (t.textContent || '').trim()),
  entry: performance.getEntriesByType('resource').map((r) => r.name).filter((n) => /Selfmade|selfmadeQty/.test(n)),
  idx: performance.getEntriesByType('resource').map((r) => r.name).filter((n) => /index-/.test(n)),
}))
console.log(JSON.stringify(s, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/tools/archive/_selfmade-qty-20261209/round-06-8090-reload.png' })
