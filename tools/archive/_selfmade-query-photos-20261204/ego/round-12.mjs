/**
 * 2026-12-04 验证:点「正面照片」里的文件能打开/预览(只读,不写任何东西)。
 */
const task = await taskSpace('selfmade-query-photos-20261204')
const page = task.page('p1')
const wait = (ms) => page.waitForTimeout(ms)
const BASE = 'http://36.140.66.163:8090'

await page.goto(`${BASE}/#/rd/selfmadeQuery`, { timeout: 60000 })
await wait(6000)
await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const ins = [...document.querySelectorAll('input')]
  const from = ins.find((i) => (i.placeholder || '') === '起')
  const to = ins.find((i) => (i.placeholder || '') === '止')
  if (from) setVal(from, '261204')
  if (to) setVal(to, '261204')
  const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '查询')
  if (btn) btn.click()
})
await wait(4000)

// 第一行「正面照片」格子里的文件 chip
const chip = await page.evaluate(() => {
  const ths = [...document.querySelectorAll('th')]
  const idx = ths.findIndex((th) => (th.innerText || '').includes('正面照片'))
  const row = document.querySelector('.el-table__body tr')
  const td = row && row.querySelectorAll('td')[idx]
  const el = td && (td.querySelector('.el-upload-list__item, a, span') || td)
  if (!el) return null
  el.scrollIntoView({ block: 'center' })
  const r = el.getBoundingClientRect()
  return { idx, text: (el.innerText || '').trim(), x: r.x + r.width / 2, y: r.y + r.height / 2 }
})
console.log('CHIP ' + JSON.stringify(chip))
if (chip) {
  await page.mouse.click(chip.x, chip.y)
  await wait(3500)
}
const state = await page.evaluate(() => ({
  dialogs: [...document.querySelectorAll('.el-dialog, .el-image-viewer__wrapper, .el-overlay')].length,
  dialogText: [...document.querySelectorAll('.el-dialog, .el-image-viewer__wrapper')]
    .map((n) => (n.innerText || '').replace(/\s+/g, ' ').slice(0, 160)),
  imgsOnPage: [...document.querySelectorAll('img')].length,
  openTabs: window.__opened || null,
}))
console.log('AFTER_CLICK ' + JSON.stringify(state, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await wait(400)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/selfmade-query-photos-20261204/round-12-preview.png' })
