// round-32.mjs — 提交后的手机端只读页:抬头「配方版本号 V0001」+ 工艺参数卡 + 明细
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/MOBILE_MIX_SCAN/doc?docNo=PL2612040001', { timeout: 60000 })
await page.waitForTimeout(4500)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }

const out = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    title: txt(document.querySelector('.mp-title') || {}),
    state: txt(document.querySelector('.mp-state') || {}),
    kvs: [...document.querySelectorAll('.mp-kv')].map(txt),
    cards: [...document.querySelectorAll('.mp-card')].map((el) => txt(el).slice(0, 140)),
    lines: [...document.querySelectorAll('.mp-line')].map((el) => txt(el).slice(0, 90)),
  }
})
console.log(JSON.stringify(out, null, 2))
await page.evaluate(() => {
  const cards = [...document.querySelectorAll('.mp-card')]
  const card = cards.find((el) => (el.textContent || '').includes('工艺参数'))
  if (card) card.scrollIntoView({ block: 'center' })
})
await page.waitForTimeout(800)
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-paper-20261206/r32-mobile-readonly.png' })
