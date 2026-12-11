const task = await taskSpace('wo-bom-sheet-20261211')
const page = task.page('p1')
const log = (...a) => console.log(...a)
const base = 'http://localhost:5173'

async function normalWin() {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await page.waitForTimeout(400)
  } catch (e) { log('restore skip: ' + e.message) }
}
async function goLocale(loc, url) {
  await page.goto(base + '/', { timeout: 45000 })
  await page.waitForTimeout(800)
  await page.evaluate((l) => { localStorage.setItem('mes_locale', l) }, loc)
  await page.goto(base + url, { timeout: 45000 })
  await page.reload({ timeout: 45000 })
  await page.waitForTimeout(4500)
}

// ── 英文桌面页(硬刷新后再读,避开语言包懒加载的竞态)──────────────
await goLocale('en', '/#/prod/plan/woBomSheet')
await normalWin()
await page.fill('.wbs-kw input', 'GD-2026-10-0229')
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.wbs-row button')].find((x) => x.classList.contains('el-button--primary'))
  if (b) b.click()
})
await page.waitForTimeout(2500)
await page.evaluate(() => {
  const tr = [...document.querySelectorAll('.wbs-table .el-table__body tbody tr')][0]
  if (tr) tr.click()
})
await page.waitForTimeout(2200)
log('EN desktop:', JSON.stringify(await page.evaluate(() => ({
  title: ((document.querySelector('.wbs-title') || {}).innerText || '').trim(),
  sub: ((document.querySelector('.wbs-sub') || {}).innerText || '').trim(),
  secs: [...document.querySelectorAll('.wbs-sec-t')].map((e) => (e.innerText || '').trim()),
  tableHead: [...document.querySelectorAll('.wbs-table thead th')].map((e) => (e.innerText || '').trim()).filter(Boolean),
  tabs: [...document.querySelectorAll('.wbs-tabs .el-tabs__item')].map((e) => (e.innerText || '').trim()),
  printBtn: ((document.querySelector('.wbs-print') || {}).innerText || '').trim(),
  paperTitle: ((document.querySelector('.wbs-paper .wbs-t') || {}).innerText || '').trim(),
  head: [...document.querySelectorAll('.wbs-paper .wbs-head .f')].map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim()),
  ths: [...document.querySelectorAll('.wbs-paper table.wbs-tb thead th')].map((e) => (e.innerText || '').trim()),
}))))
await normalWin()
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-bom-sheet-20261211/round-17-en-desktop.png' })

// 英文手机页
await goLocale('en', '/?mobile=1#/panelx/list/MOBILE_WO_BOM_SHEET')
await page.waitForTimeout(1500)
log('EN mobile:', JSON.stringify(await page.evaluate(() => ({
  title: ((document.querySelector('.mws-title') || {}).innerText || '').trim(),
  sub: ((document.querySelector('.mws-sub') || {}).innerText || '').trim(),
  secs: [...document.querySelectorAll('.mws-sec')].map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim()),
  btns: [...document.querySelectorAll('.mws-row button, .mws-print')].map((e) => (e.innerText || '').trim()),
  nav: [...document.querySelectorAll('a, .el-menu-item, [class*="nav-item"]')].map((e) => (e.innerText || '').trim()).filter((t) => t && t.length < 40).slice(0, 12),
}))))
await normalWin()
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-bom-sheet-20261211/round-17-en-mobile.png' })

// 日文桌面页
await goLocale('ja', '/#/prod/plan/woBomSheet')
await normalWin()
await page.fill('.wbs-kw input', 'GD-2026-10-0229')
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.wbs-row button')].find((x) => x.classList.contains('el-button--primary'))
  if (b) b.click()
})
await page.waitForTimeout(2500)
await page.evaluate(() => {
  const tr = [...document.querySelectorAll('.wbs-table .el-table__body tbody tr')][0]
  if (tr) tr.click()
})
await page.waitForTimeout(2200)
log('JA desktop:', JSON.stringify(await page.evaluate(() => ({
  title: ((document.querySelector('.wbs-title') || {}).innerText || '').trim(),
  secs: [...document.querySelectorAll('.wbs-sec-t')].map((e) => (e.innerText || '').trim()),
  tabs: [...document.querySelectorAll('.wbs-tabs .el-tabs__item')].map((e) => (e.innerText || '').trim()),
  printBtn: ((document.querySelector('.wbs-print') || {}).innerText || '').trim(),
  paperTitle: ((document.querySelector('.wbs-paper .wbs-t') || {}).innerText || '').trim(),
  head: [...document.querySelectorAll('.wbs-paper .wbs-head .f')].map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim()).slice(0, 4),
  ths: [...document.querySelectorAll('.wbs-paper table.wbs-tb thead th')].map((e) => (e.innerText || '').trim()),
}))))
await normalWin()
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-bom-sheet-20261211/round-17-ja-desktop.png' })

// 日文手机页
await goLocale('ja', '/?mobile=1#/panelx/list/MOBILE_WO_BOM_SHEET')
await page.waitForTimeout(1500)
log('JA mobile:', JSON.stringify(await page.evaluate(() => ({
  title: ((document.querySelector('.mws-title') || {}).innerText || '').trim(),
  secs: [...document.querySelectorAll('.mws-sec')].map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim()),
  btns: [...document.querySelectorAll('.mws-row button, .mws-print')].map((e) => (e.innerText || '').trim()),
}))))
await normalWin()
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-bom-sheet-20261211/round-17-ja-mobile.png' })

// 还原中文
await page.evaluate(() => { localStorage.setItem('mes_locale', 'zh-CN') })
await page.goto(base + '/#/prod/plan/woBomSheet', { timeout: 45000 })
await page.reload({ timeout: 45000 })
await page.waitForTimeout(2500)
log('已还原中文:', await page.evaluate(() => (document.querySelector('.wbs-title') || {}).innerText || ''))

task.finish({ keep: [] })
