const task = await taskSpace('yinjia-4req-20261203')
const page = task.page('p1')
const shot = async (name) => {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  } catch (e) {}
  await page.waitForTimeout(800)
  await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-4req-20261203/' + name + '.png' })
}
const caret = await page.evaluate(() => {
  const main = [...document.querySelectorAll('.tb-main')].find((x) => (x.innerText || '').trim() === '保存')
  const g = main && main.closest('.tb-group')
  const c = g && g.querySelector('.tb-caret')
  if (!c) return null
  const r = c.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), html: g.outerHTML.slice(0, 300) }
})
console.log('caret:', JSON.stringify(caret))
if (caret) await page.mouse.click(caret.x, caret.y, { label: '打开保存菜单' })
await page.waitForTimeout(1200)
const item = await page.evaluate(() => {
  const els = [...document.querySelectorAll('.el-dropdown-menu__item')].filter((x) => (x.innerText || '').trim() === '保存为草稿')
  const el = els.find((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && r.height > 0 })
  if (!el) return null
  const r = el.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }
})
console.log('draft item:', JSON.stringify(item))
if (item) await page.mouse.click(item.x, item.y, { label: '保存为草稿' })
await page.waitForTimeout(5000)
const state = await page.evaluate(() => ({
  toast: [...document.querySelectorAll('.el-message')].map((x) => (x.innerText || '').trim()),
  head: [...document.querySelectorAll('.field')].map((x) => (x.innerText || '').replace(/\s+/g, ' ')).slice(0, 4),
  headInputs: [...document.querySelectorAll('.fields input')].map((x) => x.value),
  body: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 260),
}))
console.log(JSON.stringify(state, null, 2))
await shot('v2-test-report-saved2')
