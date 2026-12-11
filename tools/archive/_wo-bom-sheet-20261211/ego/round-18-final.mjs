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

// 最终打包版(8090)冒烟:桌面页 + 混料预览 + 身份行 flex + 纸面标题
await page.goto('http://127.0.0.1:8090/#/prod/plan/woBomSheet', { timeout: 45000 })
await page.waitForTimeout(3500)
await normalWin()
log('工厂 =', await page.evaluate(() => (document.querySelector('.factory-name') || {}).innerText || ''))
await page.fill('.wbs-kw input', 'GD-2026-10-0229')
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.wbs-row button')].find((x) => x.classList.contains('el-button--primary'))
  if (b) b.click()
})
await page.waitForTimeout(2800)
await page.evaluate(() => {
  const tr = [...document.querySelectorAll('.wbs-table .el-table__body tbody tr')][0]
  if (tr) tr.click()
})
await page.waitForTimeout(2200)
await page.evaluate(() => {
  const tab = [...document.querySelectorAll('.wbs-tabs .el-tabs__item')].find((t) => (t.innerText || '').trim() === '混料')
  if (tab) tab.click()
})
await page.waitForTimeout(2600)
log('最终打包版 混料:', JSON.stringify(await page.evaluate(() => ({
  paperTitle: ((document.querySelector('.wbs-paper .wbs-t') || {}).innerText || '').trim(),
  cap: ((document.querySelector('.wbs-paper tr.wbs-cap') || {}).innerText || '').replace(/\s+/g, ' ').trim(),
  hasColgroup: !!document.querySelector('.wbs-paper colgroup col'),
  ths: [...document.querySelectorAll('.wbs-paper table.wbs-tb thead th')].map((e) => (e.innerText || '').trim()),
  rows: [...document.querySelectorAll('.wbs-paper table.wbs-tb tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.innerText || '').trim())),
  canPrint: !document.querySelector('.wbs-print')?.disabled,
  hint: ((document.querySelector('.wbs-hint') || {}).innerText || '').trim(),
}))))
await normalWin()
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-bom-sheet-20261211/round-18-final-8090.png' })

// 手机页冒烟(带行号直达)
await page.goto('http://127.0.0.1:8090/?mobile=1#/panelx/list/MOBILE_WO_BOM_SHEET', { timeout: 45000 })
await page.waitForTimeout(3500)
await page.fill('.mws-scan input', '0@GD-2026-10-0229@1001')
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.mws-row button')].find((x) => (x.textContent || '').trim() === '打开')
  if (b) b.click()
})
await page.waitForTimeout(2800)
log('最终打包版 手机:', JSON.stringify(await page.evaluate(() => ({
  ident: ((document.querySelector('.mws-ident') || {}).innerText || '').replace(/\s+/g, ' ').trim(),
  title: ((document.querySelector('.mws-paper .wbs-t') || {}).innerText || '').trim(),
  canPrint: !document.querySelector('.mws-print')?.disabled,
}))))
await normalWin()
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-bom-sheet-20261211/round-18-final-mobile.png' })

// 恢复中文语言(前面 i18n 走查把它改到 ja/en 过)
await page.evaluate(() => { localStorage.setItem('mes_locale', 'zh-CN') })
log('语言已还原 =', await page.evaluate(() => localStorage.getItem('mes_locale')))

task.finish({ keep: [] })
