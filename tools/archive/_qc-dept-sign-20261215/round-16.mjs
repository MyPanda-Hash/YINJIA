const task = await useTaskSpace('qc-dept-sign-20261215')
const page = task.page('p1')
const info = await page.evaluate(() => ({
  vals: [...document.querySelectorAll('.q-dept-sign input')].map(i => i.value),
  count: document.querySelectorAll('.q-dept-sign input').length,
  heads: [...document.querySelectorAll('.q-dept-sub-head')].map(e => (e.innerText || '').replace(/\s+/g, ' ').trim()),
}))
console.log(JSON.stringify(info, null, 2))
await page.evaluate(() => { const el = document.querySelector('.q-dept'); if (el) el.scrollIntoView({ block: 'center' }) })
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-qc-dept-sign-20261215/round-16.png' })
