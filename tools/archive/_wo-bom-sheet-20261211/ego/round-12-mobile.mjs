const task = await taskSpace('wo-bom-sheet-20261211')
const page = task.page('p1')
const log = (...a) => console.log(...a)

async function normalWin() {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await page.waitForTimeout(400)
  } catch (e) { log('restore skip: ' + e.message) }
}

await page.goto('http://127.0.0.1:8090/?mobile=1#/panelx/list/MOBILE_WO_BOM_SHEET', { timeout: 45000 })
await page.waitForTimeout(4000)
await normalWin()
log('URL =', await page.url())
log('工厂 =', await page.evaluate(() => (document.querySelector('.factory-name') || {}).innerText || '(无顶栏)'))
log('页面标题 =', await page.evaluate(() => (document.querySelector('.mws-title') || {}).innerText || '(空)'))

// 扫/输工单号 → 打开
await page.fill('.mws-row input', 'GD-2026-10-0229')
await page.waitForTimeout(200)
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.mws-row button')].find((x) => (x.textContent || '').trim() === '打开')
  if (b) b.click()
})
await page.waitForTimeout(3000)
const cands = await page.evaluate(() =>
  [...document.querySelectorAll('.mws-cand')].map((el) => (el.innerText || '').replace(/\s+/g, ' ').trim()))
log('候选行数 =', cands.length, JSON.stringify(cands))
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-bom-sheet-20261211/round-12-mobile-cands.png' })

// 选第 1 行(带行号的码直达,这里模拟点击)
await page.evaluate(() => {
  const el = document.querySelectorAll('.mws-cand')[0]
  if (el) el.click()
})
await page.waitForTimeout(2600)
const asm = await page.evaluate(() => ({
  ident: ((document.querySelector('.mws-ident') || {}).innerText || '').replace(/\s+/g, ' ').trim(),
  kindOn: [...document.querySelectorAll('.mws-kind.on')].map((b) => (b.innerText || '').trim()),
  title: ((document.querySelector('.mws-paper .wbs-t') || {}).innerText || '').trim(),
  ths: [...document.querySelectorAll('.mws-paper table.wbs-tb thead th')].map((t) => (t.innerText || '').trim()),
  rows: [...document.querySelectorAll('.mws-paper table.wbs-tb tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.innerText || '').trim())),
  hint: ((document.querySelector('.mws-print-hint') || {}).innerText || '').trim(),
  canPrint: !document.querySelector('.mws-print')?.disabled,
}))
log('手机·组装:', JSON.stringify(asm))
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-bom-sheet-20261211/round-12-mobile-asm.png' })

// 切「混料物料表」
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.mws-kind')].find((x) => (x.innerText || '').includes('混料物料表'))
  if (b) b.click()
})
await page.waitForTimeout(2600)
const mix = await page.evaluate(() => ({
  title: ((document.querySelector('.mws-paper .wbs-t') || {}).innerText || '').trim(),
  head: [...document.querySelectorAll('.mws-paper .wbs-head .f')].map((f) => (f.innerText || '').replace(/\s+/g, ' ').trim()),
  rows: [...document.querySelectorAll('.mws-paper table.wbs-tb tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.innerText || '').trim())),
  semi: ((document.querySelector('.mws-semi .el-select__selected-item') || {}).innerText || (document.querySelector('.mws-semi input') || {}).value || '').trim(),
  hint: ((document.querySelector('.mws-print-hint') || {}).innerText || '').trim(),
  canPrint: !document.querySelector('.mws-print')?.disabled,
}))
log('手机·混料:', JSON.stringify(mix))
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-bom-sheet-20261211/round-12-mobile-mix.png' })

// 点打印(车间没有订阅这两个类型的站点 → 应给「可到电脑端出纸」的提示,不报 500)
await page.evaluate(() => {
  const b = document.querySelector('.mws-print')
  if (b) b.click()
})
await page.waitForTimeout(3000)
const after = await page.evaluate(() => ({
  err: ((document.querySelector('.mws-err') || {}).innerText || '').trim(),
  ok: ((document.querySelector('.mws-ok') || {}).innerText || '').trim(),
}))
log('手机·点打印后:', JSON.stringify(after))
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-bom-sheet-20261211/round-12-mobile-print.png' })

task.finish({ keep: [] })
