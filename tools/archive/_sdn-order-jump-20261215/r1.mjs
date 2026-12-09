// 验证:历史送货单打印页「采购订单号 / 物料编码」成了链接,点进去到采购订单面板
const task = await taskSpace('sdn-order-jump-20261215')
const page = await task.page('p1')
await page.goto('http://127.0.0.1:8090/?v=' + Date.now() + '#/scm/supplierDeliveryNotes', { timeout: 90000 })
await page.waitForTimeout(6000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch {}
console.log('LINKS ' + JSON.stringify(await page.evaluate(() => {
  const links = [...document.querySelectorAll('.sdn-page .el-table__body .sdn-link')]
  return {
    count: links.length,
    sample: links.slice(0, 6).map((a) => ({ text: (a.textContent || '').trim(), title: a.getAttribute('title') })),
    cols: [...document.querySelectorAll('.sdn-page .el-table__header th')].map((th) => (th.textContent || '').trim()),
  }
})))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/sdn-order-jump-20261215/j1-links.png' })
// 点第一行的物料编码,看是否进采购订单面板
await page.evaluate(() => {
  const a = document.querySelector('.sdn-page .el-table__body .sdn-link')
  if (a) a.click()
})
await page.waitForTimeout(5000)
console.log('AFTER ' + JSON.stringify(await page.evaluate(() => ({
  hash: location.hash,
  title: (document.querySelector('.page-title, .el-tabs__item.is-active, h2') || {}).textContent || '',
  bodyHasOrderNo: (document.body.innerText || '').includes('采购订单'),
}))))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/sdn-order-jump-20261215/j2-jumped.png' })
