// round-18: 打开任一单拿到右栏 → 点「新增」建一张空草稿(申请人应为空)
const task = await taskSpace('qc-tcin-paper-20261203')
const page = task.page('p1')
const shot = (name) => `C:/Users/Lenovo/ego/qc-tcin-paper-20261203/${name}`
const sleep = (ms) => page.waitForTimeout(ms)

await page.goto('http://localhost:5173/#/panelx/list/QC_TC_IN?docNo=TCI-2026-11-0006', { timeout: 45000 })
await sleep(11000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await sleep(500)
} catch (e) { console.log('restore skip: ' + e.message) }

console.log('BEFORE:', JSON.stringify(await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  return { sheet: txt(document.querySelector('.approval-sheet')).slice(0, 50), rail: [...document.querySelectorAll('.as-side-btn')].map(txt) }
})))

console.log('NEW:', await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, '').trim() : '')
  const btn = [...document.querySelectorAll('.as-side-btn')].find((d) => txt(d) === '新增')
  if (!btn) return 'no 新增'
  btn.click()
  return 'clicked'
}))
await sleep(5000)
console.log('AFTER NEW:', JSON.stringify(await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  return {
    docnos: [...document.querySelectorAll('input')].map((i) => i.value).filter((v) => /^TCI-/.test(v)),
    applicant: txt(document.querySelector('.q-signline')),
    sheet: txt(document.querySelector('.approval-sheet')).slice(0, 40),
  }
})))
await page.screenshot({ path: shot('round-18-new-draft.png') })
console.log('DONE')
