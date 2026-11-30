/**
 * round-33.mjs — 线上「测试库工厂」验收(2026-11-30)
 *
 * 服务器测试库刚从正式库整库还原(结构+数据)。本轮用**登录工厂 = YINJIA-MES·测试库**进系统,
 * 确认:① 顶栏显示的是测试库;② 送料暂收单有数据(条数应等于正式库);③ 没有报错/空白。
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
// 先退出,保证能重新选工厂
await page.goto(BASE + '/?mobile=0#/logout', { timeout: 60000 })
await page.waitForTimeout(2500)
await page.goto(BASE + '/?mobile=0#/login', { timeout: 60000 })
await page.waitForTimeout(3500)

const atLogin = await page.evaluate(() => !!document.querySelector('input[placeholder*="密码"]'))
console.log('at login =', atLogin)
if (atLogin) {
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
  await page.waitForTimeout(800)
  await page.evaluate(() => document.querySelector('.el-select')?.click())
  await page.waitForTimeout(900)
  const factory = await page.evaluate(() => {
    const list = [...document.querySelectorAll('.el-select-dropdown__item')]
    const pick = list.find((i) => /测试/.test(i.textContent || ''))
    ;(pick || list[0])?.click()
    return (pick || list[0])?.textContent?.trim() || null
  })
  console.log('选的工厂 =', factory)
  await page.waitForTimeout(600)
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(8000)
}

const top = await page.evaluate(() => ({
  hash: location.hash,
  topbar: (document.querySelector('.topbar')?.innerText || '').replace(/\s+/g, ' ').slice(0, 60),
}))
console.log('登录后 =', JSON.stringify(top))

await page.goto(BASE + '/?mobile=0#/panelx/list/QC_RECV', { timeout: 60000 })
await page.waitForTimeout(7000)
try {
  await page.waitForFunction(() => {
    const rail = document.querySelector('.doc-select-rail')
    const rows = rail ? rail.querySelectorAll('.dsr-grid tbody tr') : []
    return rows.length > 0 && !(rows.length === 1 && (rows[0].textContent || '').includes('暂无数据'))
  }, undefined, { timeout: 25000 })
} catch { console.log('  (左栏行未就绪)') }
await page.waitForTimeout(800)

const state = await page.evaluate(() => {
  const rail = document.querySelector('.doc-select-rail')
  return {
    factory: (document.querySelector('.topbar')?.innerText || '').replace(/\s+/g, ' ').slice(0, 50),
    railCount: (rail?.querySelector('.dsr-count')?.textContent || '').trim(),
    railRows: rail ? rail.querySelectorAll('.dsr-grid tbody tr').length : 0,
    firstDoc: (document.querySelector('.dsr-grid tbody tr.active td, .doc-select-rail tbody tr.active td')?.textContent || '').trim(),
    toasts: [...document.querySelectorAll('.el-message')].map((m) => (m.textContent || '').trim()),
  }
})
console.log('=== 测试库工厂 · 送料暂收单 ===')
console.log(JSON.stringify(state, null, 2))
await shot('round-33-testdb-recv')

await page.cdp('Emulation.clearDeviceMetricsOverride')
await task.finish({ keep: [] })
