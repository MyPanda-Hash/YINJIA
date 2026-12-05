// round-43: 重填（正确位置）→ 保存 → 截图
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

// 确认检验项在（不在就点「带入检验要求」）
const items0 = await page.evaluate(() => [...document.querySelectorAll('.qr-table tbody tr')].map((r) => (r.textContent || '').replace(/\s+/g, ' ').trim()))
out({ items0 })
if (!items0.some((x) => x.includes('检验项目'))) {
  await page.evaluate(() => {
    const el = [...document.querySelectorAll('.qc-rec-sheet *')].find((x) => (x.textContent || '').trim() === '带入检验要求')
    if (el) el.click()
  })
  await page.waitForTimeout(2600)
}

// 数量
const qty = await page.evaluate(() => {
  const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  const ins = [...document.querySelectorAll('.qr-head-table input')]
  const set = (i, v) => { if (ins[i]) { s.call(ins[i], v); ins[i].dispatchEvent(new Event('input', { bubbles: true })); ins[i].dispatchEvent(new Event('change', { bubbles: true })) } }
  set(2, '100'); set(3, '100'); set(4, '0')
  return ins.map((i) => i.value)
})
out({ qty })

async function pick(sel, text) {
  await page.evaluate((s) => {
    const el = document.querySelector(s)
    if (!el) return
    const w = el.querySelector('.el-select__wrapper') || el
    w.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    w.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  }, sel)
  await page.waitForTimeout(500)
  const r = await page.evaluate((t) => {
    const items = [...document.querySelectorAll('.el-select-dropdown__item')].filter((e) => e.offsetParent !== null)
    const hit = items.find((e) => (e.textContent || '').trim() === t)
    if (hit) { hit.dispatchEvent(new MouseEvent('click', { bubbles: true })); return true }
    return items.map((e) => (e.textContent || '').trim())
  }, text)
  await page.waitForTimeout(400)
  return r
}

const j1 = await pick('.qr-table tbody tr:first-child td:nth-child(2) .el-select', '合格')
const j2 = await pick('.qr-foot-table tr:nth-child(1) td:nth-child(4) .el-select', '合格')
const j3 = await pick('.qr-foot-table tr:nth-child(2) td:nth-child(4) .el-select', '让步使用')
out({ j1, j2, j3 })

const state = await page.evaluate(() => {
  const t = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return { selects: [...document.querySelectorAll('.qc-rec-sheet .el-select')].map(t), qty: [...document.querySelectorAll('.qr-head-table input')].map((i) => i.value) }
})
out({ state })
await page.waitForTimeout(600)
await page.screenshot({ path: dir + '/step-06-record-filled.png', fullPage: false })

// 保存
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.as-side-btn, button')].find((x) => (x.textContent || '').trim() === '保存')
  if (b) b.click()
})
await page.waitForTimeout(1400)
await page.screenshot({ path: dir + '/step-07-record-saved.png', fullPage: false })
out({ toasts: await page.evaluate(() => [...document.querySelectorAll('.el-message')].map((x) => (x.textContent || '').trim().slice(0, 60))) })
task.finish({ keep: [] })
