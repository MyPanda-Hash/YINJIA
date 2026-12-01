/**
 * round-34.mjs — 真正切到「YINJIA-MES·测试库」工厂验收(2026-11-30)
 *
 * 上一轮没退出登录(直接跳 /login 会回到已登录态,工厂仍是正式库)。
 * 本轮走界面:右上角用户下拉 → 退出登录 → 登录页重新选工厂「测试库」→ 进系统,
 * 再开送料暂收单,确认条数与正式库一致(测试库刚从正式库整库还原)。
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
await page.waitForTimeout(400)
await page.goto(BASE + '/?mobile=0#/dashboard', { timeout: 60000 })
await page.waitForTimeout(5000)

// ① 右上角用户下拉 → 退出登录
const loggedOut = await page.evaluate(() => {
  const dd = [...document.querySelectorAll('.topbar .el-dropdown, .topbar [class*="dropdown"]')]
  if (dd[0]) dd[0].click()
  return dd.length
})
await page.waitForTimeout(1200)
const clicked = await page.evaluate(() => {
  const items = [...document.querySelectorAll('.el-dropdown-menu__item, .el-dropdown-menu li')]
  const out = items.find((i) => (i.textContent || '').includes('退出登录'))
  if (out) out.click()
  return out ? (out.textContent || '').trim() : (items.map((i) => (i.textContent || '').trim()).join('/') || 'none')
})
console.log('下拉数 =', loggedOut, ' 点到的项 =', clicked)
await page.waitForTimeout(3500)
// 有的版本会弹确认框
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.el-message-box button')].find((b) => /确定|确认/.test(b.textContent || ''))
  if (btn) btn.click()
})
await page.waitForTimeout(3000)
const afterLogout = await page.evaluate(() => ({
  hash: location.hash,
  atLogin: !!document.querySelector('input[placeholder*="密码"]'),
}))
console.log('退出后 =', JSON.stringify(afterLogout))

// ② 登录页:填账号 → 工厂选「测试库」→ 进系统
if (afterLogout.atLogin) {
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
  await page.waitForTimeout(900)
  await page.evaluate(() => document.querySelector('.el-select')?.click())
  await page.waitForTimeout(1000)
  const picked = await page.evaluate(() => {
    const list = [...document.querySelectorAll('.el-select-dropdown__item')]
    const pick = list.find((i) => /测试/.test(i.textContent || ''))
    ;(pick || list[0])?.click()
    return (pick || list[0])?.textContent?.trim() || null
  })
  console.log('工厂 =', picked)
  await page.waitForTimeout(600)
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(8000)
}

// ③ 测试库工厂下打开送料暂收单
await page.goto(BASE + '/?mobile=0#/panelx/list/QC_RECV', { timeout: 60000 })
await page.waitForTimeout(7000)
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
  const firstCell = (table?.querySelector('tbody tr td')?.textContent || '').trim()
  const po = poIdx >= 0 ? (table.querySelector('tbody tr')?.querySelectorAll('td')[poIdx]?.textContent || '').trim() : ''
  return {
    hash: location.hash,
    factory: (document.querySelector('.topbar')?.innerText || '').replace(/\s+/g, ' ').slice(0, 46),
    railCount: (rail?.querySelector('.dsr-count')?.textContent || '').trim(),
    railRows: rail ? rail.querySelectorAll('.dsr-grid tbody tr').length : 0,
    firstCell,
    firstPo: po,
    toasts: [...document.querySelectorAll('.el-message')].map((m) => (m.textContent || '').trim()),
  }
})
console.log('=== 测试库工厂 · 送料暂收单 ===')
console.log(JSON.stringify(state, null, 2))
await shot('round-34-testdb-recv')

await page.cdp('Emulation.clearDeviceMetricsOverride')
await task.finish({ keep: [] })
