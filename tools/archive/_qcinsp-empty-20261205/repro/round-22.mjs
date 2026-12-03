const task = await taskSpace('repro-qcinsp-empty-20261205')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/QC_INSP', { timeout: 45000 })
await page.waitForTimeout(6500)
const log = []
const sel = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const row = [...document.querySelectorAll('table')[0].querySelectorAll('tbody tr')]
    .find((tr) => txt(tr).includes('IJ-2026-99-0022'))
  if (!row) return 'not found'
  row.click()
  return 'clicked'
})
log.push({ step: 'select 检验单', sel })
await page.waitForTimeout(2500)
await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const g = [...document.querySelectorAll('.tb-group')].find((x) => txt(x.querySelector('.act-name') || x) === '删除')
  const caret = g && g.querySelector('.tb-caret')
  if (caret) caret.click()
})
await page.waitForTimeout(500)
log.push({ step: 'pick', picked: await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const t = [...document.querySelectorAll('.ctx-item')].find((el) => txt(el) === '删除单据')
  if (t) t.click()
  return !!t
}) })
await page.waitForTimeout(1000)
log.push({ step: 'confirm', c: await page.evaluate(() => {
  const b = document.querySelector('.el-message-box')
  if (!b) return 'no box'
  const btn = [...b.querySelectorAll('button')].find((x) => /确定|确认/.test((x.textContent || '').trim()))
  if (btn) btn.click()
  return !!btn
}) })
await page.waitForTimeout(700)
log.push({ step: 'toast', messages: await page.evaluate(() => [...document.querySelectorAll('.el-message')].map((e) => (e.textContent || '').replace(/\s+/g, ' ').trim())) })
await page.screenshot({ path: 'C:/Users/Lenovo/ego/repro-qcinsp-empty-20261205/round-22-insp-block.png' })
console.log(JSON.stringify(log, null, 2))
