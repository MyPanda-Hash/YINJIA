const task = await createTaskSpace('supplier-print-over-ratio-internal-20261215')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/', { timeout: 30000 })
await page.waitForTimeout(4000)
const info = await page.evaluate(() => ({
  url: location.href,
  hash: location.hash,
  title: document.title,
  factory: localStorage.getItem('mes_factory'),
  text: (document.body.innerText || '').slice(0, 600),
}))
console.log(JSON.stringify(info, null, 2))
