// round-23: 制程记录录入 → 新增（八水合氧氯化锆 / 主批次 261206）→ 保存
const task = await taskSpace('selfmade-fullflow-20261205')
const page = task.page('p1')
const out = (o) => console.log(JSON.stringify(o, null, 2))

await page.goto('http://localhost:5173/#/rd/selfmadeEntry', { timeout: 60000 })
await page.waitForTimeout(4000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }

out({ page: await page.evaluate(() => ({ hash: location.hash, factory: (document.querySelector('.factory:not(.locale-switch)')?.innerText || '').trim() })) })

// 新增
await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').trim() === '新增')
  if (b) b.click()
})
await page.waitForTimeout(1200)

// 填 材料名 / 主批次
const filled = await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const mat = [...document.querySelectorAll('input')].find((i) => (i.placeholder || '').includes('BK1-D'))
  const bat = [...document.querySelectorAll('input')].find((i) => (i.placeholder || '').includes('261025'))
  if (!mat || !bat) return { ok: false, inputs: [...document.querySelectorAll('input')].map((i) => i.placeholder).slice(0, 12) }
  setVal(mat, '八水合氧氯化锆')
  setVal(bat, '261206')
  return { ok: true }
})
out({ filled })
await page.waitForTimeout(800)

// 保存
await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').trim() === '保存')
  if (b) b.click()
})
await page.waitForTimeout(4500)
const st = await page.evaluate(() => {
  const t = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    docNo: (document.querySelector('.sme-no input') || {}).value || '',
    toasts: [...document.querySelectorAll('.el-message')].map(t),
    subs: [...document.querySelectorAll('.sme-sub')].map(t),
    bodyTail: (document.body.innerText || '').slice(-320),
  }
})
out({ afterSave: st })
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfmade-fullflow-20261205/round-23-saved.png', fullPage: false })
task.finish({ keep: [] })
