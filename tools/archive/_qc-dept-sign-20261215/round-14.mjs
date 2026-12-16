const task = await useTaskSpace('qc-dept-sign-20261215')
const page = task.page('p1')
await page.click('text=SCP-2026-12-0001')
try { await page.waitForFunction(() => document.querySelectorAll('.q-dept-sign input').length === 12, undefined, { timeout: 8000 }) } catch (e) { console.log('input wait: ' + e.message) }
const info = await page.evaluate(() => ({
  title: document.title,
  vals: [...document.querySelectorAll('.q-dept-sign input')].map(i => i.value),
  signCount: document.querySelectorAll('.q-dept-sign input').length,
  paperText: (document.querySelector('.approval-sheet')?.innerText || '').slice(0, 800),
}))
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-qc-dept-sign-20261215/round-14.png' })
