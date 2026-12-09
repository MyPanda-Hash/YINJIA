// 第三轮收尾:选中合并组(合并 2 张)+ 已打的单看打印记录
const task = await taskSpace('supplier-delivery-note-v3-20261215')
const page = await task.page('p1')
await page.goto('http://127.0.0.1:8090/#/scm/supplierDeliveryNotes', { timeout: 90000 })
await page.waitForTimeout(5000)

// ① 选「合并 2 张」那一组:按行上的 tag 定位
const mergedPick = await page.evaluate(() => {
  const trs = [...document.querySelectorAll('.sdn-page .el-table__body tbody tr')]
  const hit = trs.find((tr) => tr.querySelector('.sdn-tag'))
  if (hit) [...hit.querySelectorAll('td')][1].click()
  return hit ? (hit.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120) : ''
})
await page.waitForTimeout(1600)
const mergedState = await page.evaluate(() => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  const rows = [...document.querySelectorAll('.sdn-page .el-table__body tbody tr')]
  // 合并组 3 行:每行都填 100(测试"一次出整组")
  let filled = 0
  for (const tr of rows) {
    if (!(tr.textContent || '').includes('MP-T26') && !(tr.textContent || '').includes('YJ-AJ-')) continue
    const inp = tr.querySelector('.el-input-number input')
    if (!inp || inp.disabled) continue
    setter.call(inp, '100')
    inp.dispatchEvent(new Event('input', { bubbles: true }))
    inp.dispatchEvent(new Event('change', { bubbles: true }))
    inp.blur()
    filled++
  }
  return { filled }
})
await page.waitForTimeout(1500)
console.log('MERGED ' + JSON.stringify({
  hitRow: mergedPick,
  filled: mergedState.filled,
  chips: await page.evaluate(() => [...document.querySelectorAll('.sdn-printbar .sdn-chip')].map((c) => (c.textContent || '').replace(/\s+/g, ' ').trim())),
}, null, 1))
try { const w = await page.cdp('Browser.getWindowForTarget', {}); if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } }); await page.waitForTimeout(300) } catch {}
await page.screenshot({ path: 'C:/Users/Lenovo/ego/supplier-delivery-note-v3-20261215/r3-merged-ready.png' })

// ② 选中已打的那张(0003)看打印记录
await page.evaluate(() => {
  const trs = [...document.querySelectorAll('.sdn-page .el-table__body tbody tr')]
  const hit = trs.find((tr) => (tr.textContent || '').includes('MQ-2026-12-0013') || (tr.textContent || '').includes('已打') && !tr.querySelector('.sdn-tag'))
  if (hit) [...hit.querySelectorAll('td')][1].click()
})
await page.waitForTimeout(1800)
const rec = await page.evaluate(() => ({
  chips: [...document.querySelectorAll('.sdn-printbar .sdn-chip')].map((c) => (c.textContent || '').replace(/\s+/g, ' ').trim()),
  btn: (() => { const b = [...document.querySelectorAll('.sdn-printbar .el-button')].pop(); return b ? { text: (b.textContent || '').trim(), disabled: !!b.disabled } : null })(),
  recVisible: !!document.querySelector('.sdn-rec'),
  recTitle: (document.querySelector('.sdn-rec-title') || {}).textContent || '',
  recRows: [...document.querySelectorAll('.sdn-rec .el-table__body tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').trim()).slice(0, 6)),
}))
console.log('RECORD ' + JSON.stringify(rec, null, 1))
try { const w = await page.cdp('Browser.getWindowForTarget', {}); if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } }); await page.waitForTimeout(300) } catch {}
await page.screenshot({ path: 'C:/Users/Lenovo/ego/supplier-delivery-note-v3-20261215/r4-records.png' })
