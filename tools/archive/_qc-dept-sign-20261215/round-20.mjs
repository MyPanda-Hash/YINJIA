const task = await useTaskSpace('qc-dept-sign-20261215')
const page = task.page('p1')
await page.goto('http://127.0.0.1:5173/#/panelx/list/QC_SCP', { timeout: 30000 })
try { await page.waitForFunction(() => document.body.innerText.includes('SCP-2026-12-0001'), undefined, { timeout: 12000 }) } catch (e) { console.log('list wait: ' + e.message) }
if (await page.evaluate(() => document.querySelectorAll('.q-dept-sign input').length === 0)) {
  await page.click('text=SCP-2026-12-0001')
}
try { await page.waitForFunction(() => document.querySelectorAll('.q-dept-sign input').length === 12, undefined, { timeout: 12000 }) } catch (e) { console.log('inputs wait: ' + e.message) }
const info = await page.evaluate(() => {
  const el = document.querySelector('.q-dept-sign')
  const cs = el ? getComputedStyle(el) : null
  return {
    display: cs?.display,
    vals: [...document.querySelectorAll('.q-dept-sign input')].map(i => i.value),
    signWidths: [...document.querySelectorAll('.q-dept-sign .q-sign-name')].map(e => Math.round(e.getBoundingClientRect().width)),
    rects: [...document.querySelectorAll('.q-dept-sign')].map(e => { const r = e.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) } }),
  }
})
console.log(JSON.stringify(info, null, 2))
await page.evaluate(() => { const el = document.querySelector('.q-dept'); if (el) el.scrollIntoView({ block: 'center' }) })
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-qc-dept-sign-20261215/round-20.png' })
