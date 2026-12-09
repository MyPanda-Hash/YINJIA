// 第三轮:选合并那组(合并 2 张) → 再选单张 → 填每箱 → 真点打印 → 看打印记录
const task = await taskSpace('supplier-delivery-note-v3-20261215')
const page = await task.page('p1')
await page.goto('http://127.0.0.1:8090/#/scm/supplierDeliveryNotes', { timeout: 90000 })
await page.waitForTimeout(5000)

// ① 选「合并 2 张」那一组(按第一列文本找 MP-T26-0001/0002)
const mergedPick = await page.evaluate(() => {
  const trs = [...document.querySelectorAll('.sdn-page .el-table__body tbody tr')]
  const hit = trs.find((tr) => (tr.textContent || '').includes('MP-T26-0001'))
  if (hit) [...hit.querySelectorAll('td')][1].click()
  return !!hit
})
await page.waitForTimeout(1500)
const mergedState = await page.evaluate(() => ({
  picked: mergedPick,
  chips: [...document.querySelectorAll('.sdn-printbar .sdn-chip')].map((c) => (c.textContent || '').replace(/\s+/g, ' ').trim()),
  lineRows: [...document.querySelectorAll('.sdn-page .el-table__body tbody tr')].filter((tr) => (tr.textContent || '').includes('YJ-AJ-')),
  tag: (() => { const t = document.querySelector('.sdn-tag'); return t ? (t.textContent || '').trim() : '' })(),
}))
console.log('MERGED ' + JSON.stringify({ picked: mergedState.picked, chips: mergedState.chips, tag: mergedState.tag, lineRowCount: mergedState.lineRows.length }, null, 1))
try { const w = await page.cdp('Browser.getWindowForTarget', {}); if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } }); await page.waitForTimeout(300) } catch {}
await page.screenshot({ path: 'C:/Users/Lenovo/ego/supplier-delivery-note-v3-20261215/r2-merged-selected.png' })

// ② 改选单张 MP-T26-0003(1 行 300kg),填每箱 50 → 张数 6
await page.evaluate(() => {
  const trs = [...document.querySelectorAll('.sdn-page .el-table__body tbody tr')]
  const hit = trs.find((tr) => (tr.textContent || '').includes('MP-T26-0003'))
  if (hit) [...hit.querySelectorAll('td')][1].click()
})
await page.waitForTimeout(1500)
await page.evaluate(() => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  const tr = [...document.querySelectorAll('.sdn-page .el-table__body tbody tr')].find((r) => (r.textContent || '').includes('MP-T26-0003'))
  const inp = tr ? tr.querySelector('.el-input-number input') : null
  if (!inp) return
  setter.call(inp, '50')
  inp.dispatchEvent(new Event('input', { bubbles: true }))
  inp.dispatchEvent(new Event('change', { bubbles: true }))
  inp.blur()
})
await page.waitForTimeout(1200)
console.log('BEFORE PRINT ' + JSON.stringify(await page.evaluate(() => ({
  chips: [...document.querySelectorAll('.sdn-printbar .sdn-chip')].map((c) => (c.textContent || '').replace(/\s+/g, ' ').trim()),
  btn: (() => { const b = [...document.querySelectorAll('.sdn-printbar .el-button')].pop(); return b ? { text: (b.textContent || '').trim(), disabled: !!b.disabled } : null })(),
})), null, 1))
// ③ 真鼠标点「打印材料码」——会弹系统打印框,evaluate 之后可能超时(接口已经走完)
await page.click('.sdn-printbar .el-button--primary', { label: '打印材料码' })
await new Promise((r) => setTimeout(r, 12000))
