const task = await useTaskSpace('qc-dept-sign-20261215')
const page = task.page('p1')
await page.goto('http://127.0.0.1:5173/#/panelx/list/QC_SCP', { timeout: 30000 })
try { await page.waitForFunction(() => document.body.innerText.includes('SCP-2026-12-0001'), undefined, { timeout: 10000 }) } catch (e) { console.log('list wait: ' + e.message) }
let vals = await page.evaluate(() => [...document.querySelectorAll('.q-dept-sign input')].map(i => i.value))
if (!vals.includes('张三')) {
  await page.evaluate(() => {
    const el = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && (e.textContent || '').trim() === 'SCP-2026-12-0001')
    const row = el?.closest('tr, [class*=row], [class*=doc]')
    if (row) row.click()
  })
  try { await page.waitForFunction(() => [...document.querySelectorAll('.q-dept-sign input')].some(i => i.value === '张三'), undefined, { timeout: 6000 }) } catch (e) { console.log('select wait: ' + e.message) }
}
vals = await page.evaluate(() => [...document.querySelectorAll('.q-dept-sign input')].map(i => i.value))
const info = await page.evaluate(() => ({
  vals: [...document.querySelectorAll('.q-dept-sign input')].map(i => i.value),
  selectedRow: [...document.querySelectorAll('tr, [class*=tp-row], [class*=doc-row]')].map(r => (r.innerText || '').replace(/\s+/g, ' ').trim()).filter(t => t.includes('SCP-')).slice(0, 6),
  deptHeads: [...document.querySelectorAll('.q-dept-sub-head')].map(e => (e.innerText || '').replace(/\s+/g, ' ').trim()),
}))
console.log(JSON.stringify(info, null, 2))
await page.evaluate(() => {
  const el = document.querySelector('.q-dept')
  if (el) el.scrollIntoView({ block: 'center' })
})
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-qc-dept-sign-20261215/round-13.png' })
