const task = await taskSpace('verify-20261202')
const page = task.page('p1')
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.as-side-btn')].find(b => (b.textContent || '').trim() === '新增')
  if (btn) btn.click()
})
await page.waitForTimeout(2500)
console.log(JSON.stringify(await page.evaluate(() => {
  const sheet = document.querySelector('[class*="rsp-"], .approval-sheet') || document.body
  const labels = [...sheet.querySelectorAll('.q-label, .q-signitem-label, .rs-label')].map(e => (e.textContent||'').replace(/\s+/g,' ').trim()).filter(Boolean)
  const inputs = [...sheet.querySelectorAll('input')].map(e => ({ ph: e.placeholder, val: e.value, cls: String(e.className).slice(0,40) }))
  return {
    labels: labels.slice(0, 40),
    inputs: inputs.slice(0, 40),
    signRow: (document.querySelector('.q-signrow')?.textContent || '').replace(/\s+/g, ' ').trim(),
    body: (document.body.textContent || '').replace(/\s+/g, ' ').trim().slice(-500),
  }
}), null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/verify-20261202/round-05-bhc-new.png' })
