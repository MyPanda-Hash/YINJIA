const task = await useTaskSpace('qc-dept-sign-20261215')
const page = task.page('p1')
await page.cdp('Runtime.enable')
await page.cdp('Log.enable')
await page.goto('http://127.0.0.1:5173/', { timeout: 30000 })
try { await page.waitForFunction(() => document.body.innerText.trim().length > 0, undefined, { timeout: 6000 }) } catch (e) { console.log('still empty: ' + e.message) }
const events = await page.events()
const errs = []
for (const e of events) {
  const s = JSON.stringify(e)
  if (/error|exception|failed/i.test(s)) errs.push(e)
}
console.log('event count', events.length)
console.log(JSON.stringify(errs.slice(0, 20), null, 2).slice(0, 12000))
console.log(JSON.stringify(await page.evaluate(() => ({ body: document.body.innerText.slice(0, 300), html: document.body.innerHTML.slice(0, 1000) })), null, 2))
