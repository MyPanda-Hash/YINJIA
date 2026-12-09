// 切到正式库(YINJIA-MES)再验:行上出现 .sdn-link(采购订单号 + 物料编码/名称),点进采购订单
const task = await taskSpace('sdn-order-jump-20261215')
const page = await task.page('p1')
await page.goto('http://127.0.0.1:8090/?v=' + Date.now() + '#/scm/supplierDeliveryNotes', { timeout: 90000 })
await page.waitForTimeout(5000)
// 顶部「登录工厂」切换:先点带库名的那块,再点 YINJIA-MES
const switched = await page.evaluate(() => {
  const cands = [...document.querySelectorAll('.topbar, .app-header, header, .el-dropdown, span, div')]
    .filter((el) => el.children.length === 0 && /YINJIA-MES/.test(el.textContent || ''))
  const hit = cands.find((el) => /测试库/.test(el.textContent || ''))
  if (!hit) return { ok: false, seen: cands.slice(0, 5).map((e) => (e.textContent || '').trim()) }
  hit.click()
  return { ok: true, clicked: (hit.textContent || '').trim() }
})
console.log('SWITCH1 ' + JSON.stringify(switched))
await page.waitForTimeout(2500)
const picked = await page.evaluate(() => {
  const items = [...document.querySelectorAll('li, .el-dropdown-menu__item, .el-select-dropdown__item, div')]
    .filter((el) => el.children.length === 0 && (el.textContent || '').trim() === 'YINJIA-MES')
  if (!items.length) return { ok: false }
  items[0].click()
  return { ok: true }
})
console.log('SWITCH2 ' + JSON.stringify(picked))
await page.waitForTimeout(6000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
} catch {}
console.log('LINKS ' + JSON.stringify(await page.evaluate(() => {
  const links = [...document.querySelectorAll('.sdn-page .el-table__body .sdn-link')]
  return {
    factory: (document.querySelector('.topbar') || document.body).innerText.split('\n').slice(0, 3).join(' | '),
    total: (document.querySelector('.sdn-total, .sdn-toolbar') || {}).textContent || '',
    count: links.length,
    sample: links.slice(0, 8).map((a) => (a.textContent || '').trim()),
  }
})))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/sdn-order-jump-20261215/j3-prod-links.png' })
await page.evaluate(() => {
  const links = [...document.querySelectorAll('.sdn-page .el-table__body .sdn-link')]
  const material = links.find((a) => /YJ-/.test(a.textContent || ''))
  ;(material || links[0] || {}).click && (material || links[0]).click()
})
await page.waitForTimeout(6000)
console.log('AFTER ' + JSON.stringify(await page.evaluate(() => ({
  hash: location.hash,
  hasOrderDoc: (document.body.innerText || '').includes('采购订单'),
  firstCells: [...document.querySelectorAll('.panelx-list .el-table__body tr:first-child td')].slice(0, 6)
    .map((td) => (td.textContent || '').trim()),
}))))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/sdn-order-jump-20261215/j4-order.png' })
