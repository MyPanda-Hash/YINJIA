// round-05: 三张汇总页从新分类点进去都能打开(修正:先把鼠标移开再悬停,保证卡片重新弹出)
const task = await taskSpace('rd-summary-group-20261210')
const page = task.page('p1')
const base = 'http://localhost:5173/#/panelx/list/RD_FILTER_EFF'

const openCard = async () => {
  await page.goto(base, { timeout: 30000 })
  await page.waitForTimeout(3500)
  await page.mouse.move(5, 5)
  await page.waitForTimeout(500)
  const box = await page.evaluate(() => {
    const el = [...document.querySelectorAll('.nav-module')].find((x) => (x.textContent || '').includes('测试记录'))
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  if (!box) return false
  await page.mouse.move(box.x, box.y, { steps: 6 })
  await page.waitForTimeout(1200)
  return page.evaluate(() => !!document.querySelector('.fly-card .card-item'))
}
const clickItem = async (text) => page.evaluate((t) => {
  const el = [...document.querySelectorAll('.fly-card .card-item')].find((x) => (x.textContent || '').trim() === t)
  if (!el) return false
  el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  return true
}, text)
const read = async (sel) => page.evaluate((s) => ({
  hash: location.hash,
  title: document.querySelector(s)?.textContent?.replace(/\s+/g, ' ').trim() || '',
  bodyHas403: (document.body.innerText || '').includes('403'),
}), sel)

const out = {}
for (const [key, label, sel] of [
  ['testApply', '测试申请汇总表', '.tas-title'],
  ['equip', '设备使用汇总表', '.esu-title'],
  ['instr', '仪器使用汇总表', '.isu-title'],
]) {
  const cardOpen = await openCard()
  const clicked = cardOpen ? await clickItem(label) : false
  await page.waitForTimeout(2500)
  out[key] = { cardOpen, clicked, state: await read(sel) }
  await page.screenshot({ path: `C:/Users/vigna/ego/rd-summary-group-20261210/round-05-${key}.png` })
}
console.log(JSON.stringify(out, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.waitForTimeout(300)
await task.finish({ keep: [] })
