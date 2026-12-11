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

async function autoLogin() {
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

// ── ① 切到正式账套 ──────────────────────────────────────────────
await page.goto('http://127.0.0.1:8090/#/prod/plan/woBomSheet', { timeout: 40000 })
await page.waitForTimeout(2500)
await page.evaluate(() => {
  const el = [...document.querySelectorAll('.factory-name')][0]
  if (el) el.click()
})
await page.waitForTimeout(1200)
const switched = await page.evaluate(() => {
  const item = [...document.querySelectorAll('.el-dropdown-menu__item')]
    .find((el) => (el.innerText || '').trim() === 'YINJIA-MES')
  if (item) { item.click(); return true }
  return false
})
log('切正式账套:', switched)
await page.waitForTimeout(7000)
if ((await page.evaluate(() => !!document.querySelector('input[placeholder*="账号"]')))) {
  log('切账套后需要重新登录 ...')
  await autoLogin()
}
const topbar = await page.evaluate(() => (document.querySelector('[class*="factory-name"]') || {}).innerText || '')
log('当前工厂 =', topbar)

await page.goto('http://127.0.0.1:8090/#/prod/plan/woBomSheet', { timeout: 40000 })
await page.waitForTimeout(3000)
await normalWin()

// ── ② 查工单 + 行列表(正式库应有 3 行)──────────────────────────
await page.fill('.wbs-kw input', 'GD-2026-10-0229')
await page.waitForTimeout(200)
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.wbs-row button')].find((x) => (x.textContent || '').trim() === '查询')
  if (b) b.click()
})
await page.waitForTimeout(3000)
const list = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.wbs-table .el-table__body tbody tr')]
  return {
    rowCount: rows.length,
    rows: rows.map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.innerText || '').replace(/\s+/g, ' ').trim())),
    ok: (document.querySelector('.wbs-msg-ok') || {}).innerText || '',
    err: (document.querySelector('.wbs-msg-err') || {}).innerText || '',
  }
})
log('正式库行列表:', JSON.stringify(list))
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-bom-sheet-20261211/round-05-prod-lines.png' })

// ── ③ 点第一行(C-95-43 #1)→ 组装预览 ──────────────────────────
await page.evaluate(() => {
  const tr = [...document.querySelectorAll('.wbs-table .el-table__body tbody tr')][0]
  if (tr) tr.click()
})
await page.waitForTimeout(2500)
const asm = await page.evaluate(() => {
  const paper = document.querySelector('.wbs-paper')
  if (!paper) return null
  return {
    title: (paper.querySelector('.wbs-t') || {}).innerText || '',
    head: [...paper.querySelectorAll('.wbs-head .f')].map((f) => (f.innerText || '').replace(/\s+/g, ' ').trim()),
    ths: [...paper.querySelectorAll('table.wbs-tb thead th')].map((t) => (t.innerText || '').trim()),
    body: [...paper.querySelectorAll('table.wbs-tb tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.innerText || '').trim())),
    printDisabled: !!document.querySelector('.wbs-print')?.disabled,
    ident: (document.querySelector('.wbs-ident') || {}).innerText || '',
  }
})
log('正式库组装预览:', JSON.stringify(asm))
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-bom-sheet-20261211/round-05-prod-asm.png' })

// ── ④ 切「混料」页签 ───────────────────────────────────────────
await page.evaluate(() => {
  const tab = [...document.querySelectorAll('.wbs-tabs .el-tabs__item')].find((t) => (t.innerText || '').trim() === '混料')
  if (tab) tab.click()
})
await page.waitForTimeout(3000)
const mix = await page.evaluate(() => {
  const paper = document.querySelector('.wbs-paper')
  if (!paper) return null
  return {
    title: (paper.querySelector('.wbs-t') || {}).innerText || '',
    head: [...paper.querySelectorAll('.wbs-head .f')].map((f) => (f.innerText || '').replace(/\s+/g, ' ').trim()),
    ths: [...paper.querySelectorAll('table.wbs-tb thead th')].map((t) => (t.innerText || '').trim()),
    body: [...paper.querySelectorAll('table.wbs-tb tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.innerText || '').trim())),
    semi: (document.querySelector('.wbs-semi input') || {}).value || '',
    printDisabled: !!document.querySelector('.wbs-print')?.disabled,
    hint: (document.querySelector('.wbs-hint') || {}).innerText || '',
    tabActive: [...document.querySelectorAll('.wbs-tabs .el-tabs__item.is-active')].map((t) => (t.innerText || '').trim()),
  }
})
log('正式库混料预览:', JSON.stringify(mix))
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-bom-sheet-20261211/round-05-prod-mix.png' })

task.finish({ keep: [] })
