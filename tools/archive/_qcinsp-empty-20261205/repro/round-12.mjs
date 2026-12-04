const task = await taskSpace('repro-qcinsp-empty-20261205')
const page = task.page('p1')
await page.reload({ timeout: 45000 })
await page.waitForTimeout(5000)
const s = await page.evaluate(() => ({
  doc: (document.body.innerText.match(/单据：\s*([A-Za-z0-9\-]+)/) || [])[1] || '(无)',
  total: (document.body.innerText.match(/第 1\/(\d+) 张/) || [])[1] || '?',
}))
console.log(JSON.stringify(s))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/repro-qcinsp-empty-20261205/round-12-cleaned.png' })
await task.finish({ keep: [] })
