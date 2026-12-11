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

// ① 带行号的工单码直达那一行
await page.fill('.mws-scan input', '0@GD-2026-10-0229@1001')
await page.waitForTimeout(200)
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.mws-row button')].find((x) => (x.textContent || '').trim() === '打开')
  if (b) b.click()
})
await page.waitForTimeout(3000)
log('带行号码:', JSON.stringify(await page.evaluate(() => ({
  ident: ((document.querySelector('.mws-ident') || {}).innerText || '').replace(/\s+/g, ' ').trim(),
  cands: document.querySelectorAll('.mws-cand').length,
  title: ((document.querySelector('.mws-paper .wbs-t') || {}).innerText || '').trim(),
}))))

// ② 切混料 → 打印(重启后 WBS-TEST 幽灵站点已清 ⇒ 应给「可到电脑端出纸」)
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.mws-kind')].find((x) => (x.innerText || '').includes('混料物料表'))
  if (b) b.click()
})
await page.waitForTimeout(2500)
await page.evaluate(() => {
  const b = document.querySelector('.mws-print')
  if (b) b.click()
})
await page.waitForTimeout(2500)
log('无可用站点时:', JSON.stringify(await page.evaluate(() => ({
  err: ((document.querySelector('.mws-err') || {}).innerText || '').trim(),
  ok: ((document.querySelector('.mws-ok') || {}).innerText || '').trim(),
}))))
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-bom-sheet-20261211/round-14-mobile-nostation.png' })

// ③ 带行号的码指向无效行 ⇒ 提示核对二维码
await page.fill('.mws-scan input', '0@GD-2026-10-0229@1099')
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.mws-row button')].find((x) => (x.textContent || '').trim() === '打开')
  if (b) b.click()
})
await page.waitForTimeout(2500)
log('作废行码:', JSON.stringify(await page.evaluate(() => ({
  err: ((document.querySelector('.mws-err') || {}).innerText || '').trim(),
}))))

// ④ 手输工单号(多行)→ 候选列表
await page.fill('.mws-scan input', 'GD-2026-09-0009')
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.mws-row button')].find((x) => (x.textContent || '').trim() === '打开')
  if (b) b.click()
})
await page.waitForTimeout(3000)
log('手输工单号(多行):', JSON.stringify(await page.evaluate(() => ({
  cands: document.querySelectorAll('.mws-cand').length,
  ok: ((document.querySelector('.mws-ok') || {}).innerText || '').trim(),
  first: ((document.querySelector('.mws-cand') || {}).innerText || '').replace(/\s+/g, ' ').trim(),
}))))
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-bom-sheet-20261211/round-14-mobile-cands.png' })

task.finish({ keep: [] })
