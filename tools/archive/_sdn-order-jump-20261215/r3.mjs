// 测试库造了 3 张临时送货单:验「采购订单号/物料编码」是链接,点物料跳那张采购订单
const task = await taskSpace('sdn-order-jump-20261215')
const page = await task.page('p1')
await page.goto('http://127.0.0.1:8090/?v=' + Date.now() + '#/scm/supplierDeliveryNotes', { timeout: 90000 })
await page.waitForTimeout(6000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
} catch {}
console.log('LINKS ' + JSON.stringify(await page.evaluate(() => {
  const links = [...document.querySelectorAll('.sdn-page .el-table__body .sdn-link')]
  return {
    total: (document.body.innerText.match(/共 \d+ 张送货单/) || [''])[0],
    count: links.length,
    sample: links.slice(0, 6).map((a) => ({ t: (a.textContent || '').trim(), tip: a.getAttribute('title') })),
  }
})))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/sdn-order-jump-20261215/j5-links.png' })
// 点「物料编码」那个链接(形如 YJ-…)
const clicked = await page.evaluate(() => {
  const links = [...document.querySelectorAll('.sdn-page .el-table__body .sdn-link')]
  const material = links.find((a) => /^YJ-/.test((a.textContent || '').trim()) && /采购订单/.test(a.getAttribute('title') || ''))
  if (!material) return { ok: false, seen: links.map((a) => (a.textContent || '').trim()).slice(0, 6) }
  material.click()
  return { ok: true, text: (material.textContent || '').trim() }
})
console.log('CLICK ' + JSON.stringify(clicked))
await page.waitForTimeout(6000)
console.log('AFTER ' + JSON.stringify(await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.el-table__body tr')].slice(0, 3).map((tr) =>
    [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').trim()).slice(0, 5))
  return { hash: location.hash, rows, bodyHead: (document.body.innerText || '').slice(0, 120) }
})))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/sdn-order-jump-20261215/j6-order.png' })
