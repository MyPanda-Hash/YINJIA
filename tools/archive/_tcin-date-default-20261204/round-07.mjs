const task = await taskSpace('tcin-date-default-20261204')
const page = task.page('p1')

// 点左栏那张草稿 TCI-2026-10-0001
const clicked = await page.evaluate(() => {
  const cell = [...document.querySelectorAll('.dsr-no')].find((el) => (el.textContent || '').trim() === 'TCI-2026-10-0001')
  if (!cell) return false
  const row = cell.closest('tr')
  row.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  return true
})
console.log('clicked draft: ' + clicked)
await page.waitForTimeout(5000)

const out = await page.evaluate(() => {
  const sheet = document.querySelector('[class*="as-sheet"], .as-wrap, .doc-sheet, [class*="rsp-"]') || document.body
  const dateInputs = [...sheet.querySelectorAll('.q-date-in input')].map((i) => i.value)
  // 申请人那一行的容器文本(定位到「申请人」所在的 .q-sign-date 或 .q-row)
  const signLine = [...sheet.querySelectorAll('*')].find((el) => el.children.length <= 6 && (el.textContent || '').includes('申请人') && (el.textContent || '').includes('年'))
  return {
    docNo: (sheet.querySelector('[class*="no"], .as-docno') || {}).textContent || '',
    dateInputs,
    signLineText: signLine ? (signLine.textContent || '').replace(/\s+/g, ' ').trim() : '(not found)',
    signLineHtml: signLine ? signLine.outerHTML.slice(0, 700) : '',
    editable: !!sheet.querySelector('.q-date-in input'),
  }
})
console.log(JSON.stringify(out, null, 2))

// 截「申请人」那一行所在的纸面底部
const box = await page.evaluate(() => {
  const el = [...document.querySelectorAll('.q-date-in input')][0]
  if (!el) return null
  const r = el.getBoundingClientRect()
  return { x: Math.max(0, r.left - 620), y: Math.max(0, r.top - 60), width: 900, height: 220 }
})
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/vigna/ego/tcin-date-20261204/round-07-draft-full.png' })
if (box) await page.screenshot({ path: 'C:/Users/vigna/ego/tcin-date-20261204/round-07-draft-sign.png', clip: box })
console.log('clip: ' + JSON.stringify(box))
