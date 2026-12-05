// round-40: 【流程截图】制程记录录入 → 新增 → 填 → 保存
const task = await taskSpace('selfmade-fullflow-20261205')
const page = task.page('p1')
const out = (o) => console.log(JSON.stringify(o, null, 2))
const dir = 'D:/workspace/yinjia/_scratch/ego-selfmade-fullflow-20261205/steps'

await page.goto('http://localhost:5173/#/rd/selfmadeEntry', { timeout: 60000 })
await page.waitForTimeout(4200)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }

// ① 新增（空白单）
await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').trim() === '新增')
  if (b) b.click()
})
await page.waitForTimeout(1500)
await page.screenshot({ path: dir + '/step-01-selfmade-new.png', fullPage: false })

// ② 填材料名 / 主批次
const filled = await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const mat = [...document.querySelectorAll('input')].find((i) => (i.placeholder || '').includes('BK1-D'))
  const bat = [...document.querySelectorAll('input')].find((i) => (i.placeholder || '').includes('261025'))
  if (!mat || !bat) return false
  setVal(mat, '八水合氧氯化锆')
  setVal(bat, '261207')
  return true
})
await page.waitForTimeout(900)
await page.screenshot({ path: dir + '/step-02-selfmade-filled.png', fullPage: false })
out({ filled })

// ③ 保存
await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').trim() === '保存')
  if (b) b.click()
})
await page.waitForTimeout(1600)
await page.screenshot({ path: dir + '/step-03-selfmade-saved.png', fullPage: false })
const st = await page.evaluate(() => ({
  docNo: (document.querySelector('.sme-no input') || {}).value || '',
  toasts: [...document.querySelectorAll('.el-message')].map((x) => (x.textContent || '').trim()),
  subs: [...document.querySelectorAll('.sme-sub')].map((x) => (x.textContent || '').trim()),
}))
out(st)
task.finish({ keep: [] })
