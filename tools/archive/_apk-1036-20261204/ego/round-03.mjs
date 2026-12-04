/**
 * 2026-12-04 线上核对(只读):点开左侧那张混料单,读纸面上的「配料人 / 确认人」是姓名还是账号。
 */
const task = await taskSpace('mix-live-check-20261204')
const page = task.page('p1')
const wait = (ms) => page.waitForTimeout(ms)
const BASE = 'http://36.140.66.163:8090'

await page.goto(`${BASE}/#/panelx/list/WO_MIXING_LIST`, { timeout: 60000 })
await wait(8000)

// 左侧单据行(文本里带 PL 单号的那一条)
const item = await page.evaluate(() => {
  const el = [...document.querySelectorAll('div,li,tr')]
    .filter((n) => /PL\d{6,}/.test(n.innerText || '') && (n.innerText || '').length < 80)
    .pop()
  if (!el) return null
  el.scrollIntoView({ block: 'center' })
  const r = el.getBoundingClientRect()
  return { text: (el.innerText || '').replace(/\s+/g, ' ').trim(), x: r.x + Math.min(40, r.width / 2), y: r.y + r.height / 2 }
})
console.log('ITEM ' + JSON.stringify(item))
if (item) {
  await page.mouse.click(item.x, item.y)
  await wait(5000)
}
const sheet = await page.evaluate(() => {
  const root = document.querySelector('[class*="mrl-sheet"], [class*="mr-sheet"], table')
  const all = (document.body.innerText || '').replace(/\s+/g, ' ')
  const grab = (label) => {
    const m = all.match(new RegExp(label + '\\s*([^\\s]{1,14})'))
    return m ? m[1] : ''
  }
  return {
    hasSheet: !!root,
    people: { 配料人: grab('配料人'), 确认人: grab('确认人'), 创建人: grab('创建人') },
    thrift: all.slice(all.indexOf('混料记录 版式') > 0 ? all.indexOf('混料记录 版式') - 200 : 0, 900),
    cells: root ? [...root.querySelectorAll('td,th')].map((n) => (n.innerText || '').replace(/\s+/g, ' ').trim()).slice(0, 30) : [],
  }
})
console.log('SHEET ' + JSON.stringify(sheet, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await wait(400)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-live-check-20261204/round-03-mix-sheet-open.png' })
