// round-41: 【流程截图】待检验目录出现新行 → ↗ 打开记录 → 填检验 → 保存
const task = await taskSpace('selfmade-fullflow-20261205')
const page = task.page('p1')
const out = (o) => console.log(JSON.stringify(o, null, 2))
const dir = 'D:/workspace/yinjia/_scratch/ego-selfmade-fullflow-20261205/steps'

await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_CATALOG', { timeout: 60000 })
await page.waitForTimeout(4500)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }

// ④ 目录新行
await page.screenshot({ path: dir + '/step-04-catalog-row.png', fullPage: false })
out({ catalog: await page.evaluate(() => [...document.querySelectorAll('.catalog-sheet tbody tr')].map((tr) => (tr.textContent || '').replace(/\s+/g, ' ').trim())) })

// ⑤ 点 ↗ 打开记录（新页签）
const clicked = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.catalog-sheet tbody tr')]
  const row = rows.find((tr) => (tr.textContent || '').includes('261207'))
  const link = row && [...row.querySelectorAll('.cs-link')].find((x) => (x.getAttribute('title') || '').includes('跳转到该检验数据记录'))
  if (link) { link.click(); return true }
  return false
})
await page.waitForTimeout(4500)
await page.screenshot({ path: dir + '/step-05-record-open.png', fullPage: false })
out({ clicked, record: await page.evaluate(() => ({ hash: location.hash, items: [...document.querySelectorAll('.qr-table tbody tr')].map((r) => (r.textContent || '').replace(/\s+/g, ' ').trim()) })) })

// ⑥ 填数量 + 判定 + 结论 + 处理意见
const fill = await page.evaluate(() => {
  const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  const ins = [...document.querySelectorAll('.qr-head-table input')]
  const set = (i, v) => { if (ins[i]) { s.call(ins[i], v); ins[i].dispatchEvent(new Event('input', { bubbles: true })); ins[i].dispatchEvent(new Event('change', { bubbles: true })) } }
  set(2, '100'); set(3, '100'); set(4, '0')
  return ins.map((i) => i.value)
})
async function pick(selectSel, text) {
  await page.evaluate((sel) => {
    const el = document.querySelector(sel)
    if (!el) return
    const w = el.querySelector('.el-select__wrapper') || el
    w.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    w.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  }, selectSel)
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
const j1 = await pick('.qr-table tbody tr:first-child .c-judge .el-select, .qr-table tbody tr:first-child td:nth-child(2) .el-select', '合格')
const j2 = await pick('.qr-foot-table td:nth-child(2) .el-select', '合格')
const j3 = await pick('.qr-foot-table td:nth-child(4) .el-select', '让步使用')
out({ fill, j1, j2, j3 })
await page.waitForTimeout(600)
await page.screenshot({ path: dir + '/step-06-record-filled.png', fullPage: false })

// ⑦ 保存（截 toast）
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.as-side-btn, button')].find((x) => (x.textContent || '').trim() === '保存')
  if (b) b.click()
})
await page.waitForTimeout(1500)
await page.screenshot({ path: dir + '/step-07-record-saved.png', fullPage: false })
out({ toasts: await page.evaluate(() => [...document.querySelectorAll('.el-message')].map((x) => (x.textContent || '').trim())) })
task.finish({ keep: [] })
