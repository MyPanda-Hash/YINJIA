const task = await taskSpace('selfmade-insp-20261204')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/', { timeout: 60000 })
await page.waitForTimeout(4000)
console.log(JSON.stringify(await page.evaluate(() => ({
  url: location.href,
  hash: location.hash,
  title: document.title,
  text: (document.body.innerText || '').slice(0, 600),
})), null, 2))
console.log(await page.snapshot())
