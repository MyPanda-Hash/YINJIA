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
async function setLocale(loc) {
  await page.evaluate((l) => { localStorage.setItem('mes_locale', l) }, loc)
}
async function readDesktop() {
  await page.goto(base + '/#/prod/plan/woBomSheet', { timeout: 45000 })
  await page.waitForTimeout(3500)
  await page.fill('.wbs-kw input', 'GD-2026-10-0229')
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('.wbs-row button')].find((x) => (x.textContent || '').trim().length > 0 && x.classList.contains('el-button--primary'))
    if (b) b.click()
  })
  await page.waitForTimeout(2500)
  await page.evaluate(() => {
    const tr = [...document.querySelectorAll('.wbs-table .el-table__body tbody tr')][0]
    if (tr) tr.click()
  })
  await page.waitForTimeout(2200)
  const asm = await page.evaluate(() => ({
    nav: ((document.querySelector('.wbs-title') || {}).innerText || '').trim(),
    sub: ((document.querySelector('.wbs-sub') || {}).innerText || '').trim(),
    secT: [...document.querySelectorAll('.wbs-sec-t')].map((e) => (e.innerText || '').trim()),
    tableHead: [...document.querySelectorAll('.wbs-table thead th')].map((e) => (e.innerText || '').trim()).filter(Boolean),
    tabs: [...document.querySelectorAll('.wbs-tabs .el-tabs__item')].map((e) => (e.innerText || '').trim()),
    printBtn: ((document.querySelector('.wbs-print') || {}).innerText || '').trim(),
    paperTitle: ((document.querySelector('.wbs-paper .wbs-t') || {}).innerText || '').trim(),
    head: [...document.querySelectorAll('.wbs-paper .wbs-head .f')].map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim()),
    ths: [...document.querySelectorAll('.wbs-paper table.wbs-tb thead th')].map((e) => (e.innerText || '').trim()),
    menu: [...document.querySelectorAll('.factory-name')].length,
  }))
  return asm
}

await page.goto(base + '/#/prod/plan/woBomSheet', { timeout: 45000 })
await page.waitForTimeout(3000)
if (await page.evaluate(() => !!document.querySelector('input[placeholder*="账号"]'))) {
  await page.evaluate(() => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const ins = [...document.querySelectorAll('input')]
    const u = ins.find((i) => (i.placeholder || '').includes('账号'))
    const p = ins.find((i) => (i.placeholder || '').includes('密码'))
    if (u) setVal(u, 'admin')
    if (p) setVal(p, '123456')
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(5000)
}
await normalWin()

// 英文
await setLocale('en')
log('EN:', JSON.stringify(await readDesktop()))
await normalWin()
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-bom-sheet-20261211/round-16-en-desktop.png' })

// 英文手机页 + 手机菜单
await page.goto(base + '/?mobile=1#/panelx/list/MOBILE_WO_BOM_SHEET', { timeout: 45000 })
await page.waitForTimeout(3500)
const enMob = await page.evaluate(() => ({
  title: ((document.querySelector('.mws-title') || {}).innerText || '').trim(),
  sub: ((document.querySelector('.mws-sub') || {}).innerText || '').trim(),
  secs: [...document.querySelectorAll('.mws-sec')].map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim()),
  buttons: [...document.querySelectorAll('button')].map((e) => (e.innerText || '').trim()).filter(Boolean).slice(0, 10),
  navText: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 320),
}))
log('EN mobile:', JSON.stringify(enMob))
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-bom-sheet-20261211/round-16-en-mobile.png' })

// 日文
await setLocale('ja')
log('JA:', JSON.stringify(await readDesktop()))
await normalWin()
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-bom-sheet-20261211/round-16-ja-desktop.png' })
await page.goto(base + '/?mobile=1#/panelx/list/MOBILE_WO_BOM_SHEET', { timeout: 45000 })
await page.waitForTimeout(3200)
log('JA mobile:', JSON.stringify(await page.evaluate(() => ({
  title: ((document.querySelector('.mws-title') || {}).innerText || '').trim(),
  secs: [...document.querySelectorAll('.mws-sec')].map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim()),
  navText: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 260),
}))))
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-bom-sheet-20261211/round-16-ja-mobile.png' })

// 还原中文
await setLocale('zh-CN')
await page.goto(base + '/#/prod/plan/woBomSheet', { timeout: 45000 })
await page.waitForTimeout(2500)
log('已还原:', await page.evaluate(() => ({ loc: localStorage.getItem('mes_locale'), t: (document.querySelector('.wbs-title') || {}).innerText })))

task.finish({ keep: [] })
