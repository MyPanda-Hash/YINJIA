// round-47: 把 ZZJY-2026-12-0003 改成「让步接收」（不合格 10 / 合格 90 / 结论=不合格）→ 保存
const task = await taskSpace('selfmade-fullflow-20261205')
const page = task.page('p1')
const out = (o) => console.log(JSON.stringify(o, null, 2))
const dir = 'D:/workspace/yinjia/_scratch/ego-selfmade-fullflow-20261205/steps'

await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_INSP_REC?docNo=ZZJY-2026-12-0003', { timeout: 60000 })
await page.waitForTimeout(4500)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }

// 数量：送检 100 / 合格 90 / 不合格 10
const qty = await page.evaluate(() => {
  const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  const ins = [...document.querySelectorAll('.qr-head-table input')]
  const set = (i, v) => { if (ins[i]) { s.call(ins[i], v); ins[i].dispatchEvent(new Event('input', { bubbles: true })); ins[i].dispatchEvent(new Event('change', { bubbles: true })) } }
  set(2, '100'); set(3, '90'); set(4, '10')
  return ins.map((i) => i.value)
})
out({ qty })

const openIdx = (scope, idx) => page.evaluate(({ scope, idx }) => {
  const box = document.querySelector(scope)
  if (!box) return 'no-scope'
  const target = [...box.querySelectorAll('.el-select')][idx]
  if (!target) return 'no-select'
  const w = target.querySelector('.el-select__wrapper') || target
  w.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
  w.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  return 'ok'
}, { scope, idx })
const pickText = async (t) => {
  const r = await page.evaluate((txt) => {
    const items = [...document.querySelectorAll('.el-select-dropdown__item')].filter((e) => e.offsetParent !== null)
    const hit = items.find((e) => (e.textContent || '').trim() === txt)
    if (hit) { hit.dispatchEvent(new MouseEvent('click', { bubbles: true })); return true }
    return items.map((e) => (e.textContent || '').trim())
  }, t)
  await page.waitForTimeout(400)
  return r
}

// 单项判定：合格（第一行）
out({ openJudge: await openIdx('.qr-table', 1) })
await page.waitForTimeout(500)
out({ judge: await pickText('合格') })

// 检验结论：不合格
out({ openVerdict: await openIdx('.qr-foot-table', 0) })
await page.waitForTimeout(600)
out({ verdictOpts: await page.evaluate(() => [...document.querySelectorAll('.el-select-dropdown__item')].filter((e) => e.offsetParent !== null).map((e) => (e.textContent || '').trim())) })
out({ verdict: await pickText('不合格') })

// 处理意见：让步使用（已有则直接选）
await page.evaluate(() => {
  const box = document.querySelector('.qr-foot-table')
  const target = [...box.querySelectorAll('.el-select')][1]
  const w = target.querySelector('.el-select__wrapper') || target
  w.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
  w.dispatchEvent(new MouseEvent('click', { bubbles: true }))
})
await page.waitForTimeout(600)
let dp = await pickText('让步使用')
if (!dp) {
  dp = await page.evaluate(() => {
    const inp = [...document.querySelectorAll('.qr-foot-table .el-select')][1].querySelector('input')
    if (!inp) return 'no-input'
    inp.focus()
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(inp, '让步使用')
    inp.dispatchEvent(new Event('input', { bubbles: true }))
    inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    return 'typed'
  })
  await page.waitForTimeout(600)
  await pickText('让步使用')
}
out({ disposal: dp })

out({ state: await page.evaluate(() => {
  const t = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return { selects: [...document.querySelectorAll('.qc-rec-sheet .el-select')].map(t), qty: [...document.querySelectorAll('.qr-head-table input')].map((i) => i.value) }
}) })
await page.waitForTimeout(500)
await page.screenshot({ path: dir + '/step-18-nonconforming-filled.png', fullPage: false })

// 保存
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.as-side-btn, button')].find((x) => (x.textContent || '').trim() === '保存')
  if (b) b.click()
})
await page.waitForTimeout(1600)
out({ toasts: await page.evaluate(() => [...document.querySelectorAll('.el-message')].map((x) => (x.textContent || '').trim().slice(0, 40))) })
await page.screenshot({ path: dir + '/step-19-nonconforming-saved.png', fullPage: false })
task.finish({ keep: [] })
