// round-09.mjs — 手机端「混料单明细」:工艺参数四格(开始/结束时间/转速/物料水分)+ 配方版本号
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/MOBILE_MIX_SCAN/doc?wo=GD-2026-11-0007&line=5', { timeout: 60000 })
await page.waitForTimeout(4500)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }

const info = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const card = [...document.querySelectorAll('.mp-card')].find((el) => (txt(el) || '').includes('工艺参数'))
  const inputs = card ? [...card.querySelectorAll('input')].map((i) => ({ ph: i.placeholder || '', val: i.value || '' })) : []
  const kvs = [...document.querySelectorAll('.mp-kv')].map((el) => txt(el))
  return {
    hash: location.hash,
    hasParamCard: !!card,
    paramCardText: card ? txt(card).slice(0, 220) : '',
    inputs,
    kvSample: kvs.slice(0, 12),
  }
})
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-paper-20261206/r09-mobile-params.png', fullPage: true })
