const task = await taskSpace('verify-20261202')
const page = task.page('p1')
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.el-message-box button, .el-dialog button')].find(b => (b.textContent||'').trim() === '不保存')
  if (btn) btn.click()
})
await page.waitForTimeout(1000)
await page.goto('http://127.0.0.1:8090/#/panelx/list/QC_PROC_INSP?docNo=ZC-2026-12-0002', { timeout: 30000 })
await page.waitForTimeout(4000)
console.log(JSON.stringify(await page.evaluate(() => {
  const all = [...document.querySelectorAll('input')].map(i => ({ ph: i.placeholder, val: i.value, cls: String(i.className).slice(0,50) }))
  const labels = [...document.querySelectorAll('td, th, .qr-label, .qr-cell-label, label')].map(e => (e.textContent||'').replace(/\s+/g,' ').trim()).filter(t => t && t.length < 20)
  return {
    inputs: all.slice(0, 30),
    labels: labels.slice(0, 40),
    body: (document.body.textContent || '').replace(/\s+/g,' ').trim().slice(0, 500),
  }
}), null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/verify-20261202/round-15-proc-doc.png' })
