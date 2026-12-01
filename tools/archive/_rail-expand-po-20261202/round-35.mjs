/**
 * round-35.mjs — 清会话后重新登录到「YINJIA-MES·测试库」工厂(2026-11-30)
 *
 * 上一轮用户下拉里点不到「退出登录」(那是多级菜单)。本轮直接清掉本地会话
 * (localStorage 的 token)再回登录页 + 选测试库工厂 —— 目的只有一个:
 * 确认服务器上的测试库**已经能正常登录、打开单据、数据与正式库一致**。
 */
const task = await taskSpace('rail-expand-po-20261202')
const page = task.page('p1')
const OUT = 'C:/Users/Lenovo/ego/rail-expand-po-20261202'
const BASE = 'http://36.140.66.163:8090'

async function shot(name) {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) {
      await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    }
    await page.waitForTimeout(400)
  } catch (e) { console.log('restore skip: ' + e.message) }
  await page.screenshot({ path: `${OUT}/${name}.png` })
}

await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
await page.waitForTimeout(300)
await page.goto(BASE + '/?mobile=0#/dashboard', { timeout: 60000 })
await page.waitForTimeout(3000)
const cleared = await page.evaluate(() => {
  const before = Object.keys(localStorage).length
  localStorage.clear()
  sessionStorage.clear()
  return { before, after: Object.keys(localStorage).length }
})
console.log('清会话 =', JSON.stringify(cleared))
await page.goto(BASE + '/?mobile=0#/login', { timeout: 60000 })
await page.reload()
await page.waitForTimeout(4000)

const atLogin = await page.evaluate(() => !!document.querySelector('input[placeholder*="密码"]'))
console.log('at login =', atLogin)
if (!atLogin) {
  console.log('[WARN] 仍在登录态,后续结果仅作参考')
} else {
  await page.evaluate(() => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const ins = [...document.querySelectorAll('input')]
    const acc = ins.find((i) => (i.placeholder || '').includes('账号'))
    const pwd = ins.find((i) => (i.placeholder || '').includes('密码'))
    if (acc) setVal(acc, 'admin')
    if (pwd) setVal(pwd, '123456')
  })
  await page.waitForTimeout(1000)
  await page.evaluate(() => document.querySelector('.el-select')?.click())
  await page.waitForTimeout(1200)
  const picked = await page.evaluate(() => {
    const list = [...document.querySelectorAll('.el-select-dropdown__item')]
    const texts = list.map((i) => (i.textContent || '').trim())
    const pick = list.find((i) => /测试/.test(i.textContent || ''))
    ;(pick || list[0])?.click()
    return { options: texts, picked: (pick || list[0])?.textContent?.trim() || null }
  })
  console.log('工厂下拉 =', JSON.stringify(picked))
  await page.waitForTimeout(700)
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(9000)
}

await page.goto(BASE + '/?mobile=0#/panelx/list/QC_RECV', { timeout: 60000 })
await page.waitForTimeout(8000)
try {
  await page.waitForFunction(() => {
    const rail = document.querySelector('.doc-select-rail')
    const rows = rail ? rail.querySelectorAll('.dsr-grid tbody tr') : []
    return rows.length > 0 && !(rows.length === 1 && (rows[0].textContent || '').includes('暂无数据'))
  }, undefined, { timeout: 30000 })
} catch { console.log('  (左栏行未就绪)') }
await page.waitForTimeout(1000)

const state = await page.evaluate(() => {
  const rail = document.querySelector('.doc-select-rail')
  const table = rail?.querySelector('.dsr-grid table')
  const heads = [...(table?.querySelectorAll('thead th') || [])].map((th) => (th.textContent || '').trim())
  const poIdx = heads.indexOf('采购订单号')
  const row = table?.querySelector('tbody tr')
  const cells = row ? [...row.querySelectorAll('td')].map((td) => (td.textContent || '').trim()) : []
  return {
    factory: (document.querySelector('.topbar')?.innerText || '').replace(/\s+/g, ' ').slice(0, 46),
    docNo: (document.querySelector('.doc-select-rail tbody tr.active td')?.textContent || '').trim(),
    railCount: (rail?.querySelector('.dsr-count')?.textContent || '').trim(),
    railRows: rail ? rail.querySelectorAll('.dsr-grid tbody tr').length : 0,
    firstRowCells: cells.slice(0, 6),
    firstPo: poIdx >= 0 ? (cells[poIdx] || '') : '',
    toasts: [...document.querySelectorAll('.el-message')].map((m) => (m.textContent || '').trim()),
  }
})
console.log('=== 测试库工厂 · 送料暂收单 ===')
console.log(JSON.stringify(state, null, 2))
await shot('round-35-testdb-recv')

await page.cdp('Emulation.clearDeviceMetricsOverride')
await task.finish({ keep: [] })
