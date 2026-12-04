const task = await taskSpace('repro-qcinsp-empty-20261205')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/QC_INSP', { timeout: 45000 })
await page.waitForTimeout(6000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
} catch (e) {}
const log = []
const snap = async (tag) => {
  const s = await page.evaluate(() => {
    const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
    const t = document.querySelectorAll('table')[1]
    return {
      doc: (document.body.innerText.match(/单据：\s*([A-Za-z0-9\-]+)/) || [])[1] || '',
      status: (document.body.innerText.match(/草稿|已审核|审批中|已作废/) || [])[0] || '',
      detailRows: t ? t.querySelectorAll('tbody tr').length : -1,
      msg: [...document.querySelectorAll('.el-message')].map(txt).slice(0, 3),
      box: document.querySelector('.el-message-box') ? txt(document.querySelector('.el-message-box')).slice(0, 140) : '',
    }
  })
  log.push({ tag, ...s })
  return s
}
// 选到 fixture B 的单据(IJ-2026-99-0012)
const pick = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const row = [...document.querySelectorAll('table')[0].querySelectorAll('tbody tr')]
    .find((tr) => txt(tr).includes('IJ-2026-99-0012'))
  if (!row) return 'not found'
  row.click()
  return 'clicked'
})
log.push({ step: 'select doc', pick })
await page.waitForTimeout(2500)
await snap('after select')

const clickDelete = () => page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const b = [...document.querySelectorAll('button, span, div')]
    .filter((el) => txt(el) === '删除' && el.offsetParent !== null && el.children.length <= 1)[0]
  if (b) b.click()
  return !!b
})
const tick = () => page.evaluate(() => {
  const cb = [...document.querySelectorAll('.el-checkbox')].find((c) => c.closest('tr') && /方解石|YCYX|XC-2040/.test(c.closest('tr').textContent))
  if (!cb) return 'row checkbox not found'
  cb.click()
  return 'ticked'
})
const confirm = () => page.evaluate(() => {
  const box = document.querySelector('.el-message-box')
  if (!box) return 'no box'
  const btn = [...box.querySelectorAll('button')].find((b) => /确定|确认/.test((b.textContent || '').trim()))
  if (!btn) return 'no confirm btn'
  btn.click()
  return 'confirmed'
})

await clickDelete()
await page.waitForTimeout(1200)
await snap('after 删除#1 (进删除模式)')
const t = await tick()
log.push({ step: 'tick', t })
await page.waitForTimeout(600)
await clickDelete()
await page.waitForTimeout(1500)
const mid = await snap('after 删除#2')
if (mid.box) {
  const c = await confirm()
  log.push({ step: 'confirm', c })
  await page.waitForTimeout(2500)
}
const fin = await snap('final')
await page.screenshot({ path: 'C:/Users/Lenovo/ego/repro-qcinsp-empty-20261205/round-10-frontend-guard.png' })
console.log(JSON.stringify(log, null, 2))
