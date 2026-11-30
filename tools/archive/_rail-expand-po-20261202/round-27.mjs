/**
 * round-27.mjs — 精确定位**可见**明细表,量「是否还有被切/省略的格子」(2026-11-30)
 *
 * round-26 命中了打印专用隐藏表(.doc-print .dp-table,格高 0)。本轮先枚举所有
 * 含「采购订单行号」的表并标出是否可见,再对可见那张逐格量 clipped / white-space。
 */
const task = await taskSpace('rail-expand-po-20261202')
const page = task.page('p1')
const OUT = 'C:/Users/Lenovo/ego/rail-expand-po-20261202'
const BASE = 'http://localhost:5173'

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

async function loginIfNeeded() {
  const atLogin = await page.evaluate(() => !!document.querySelector('input[placeholder*="密码"]'))
  if (!atLogin) return false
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
  const needFactory = await page.evaluate(() => (document.body.innerText || '').includes('请选择登录工厂'))
  if (needFactory) {
    await page.evaluate(() => document.querySelector('.el-select')?.click())
    await page.waitForTimeout(900)
    await page.evaluate(() => document.querySelectorAll('.el-select-dropdown__item')[0]?.click())
    await page.waitForTimeout(400)
  }
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(7000)
  return true
}

await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1155, height: 600, deviceScaleFactor: 1, mobile: false })
await page.waitForTimeout(400)
await page.goto(BASE + '/?mobile=0#/panelx/list/QC_RECV', { timeout: 60000 })
await page.waitForTimeout(3000)
await loginIfNeeded()
await page.goto(BASE + '/?mobile=0#/panelx/list/QC_RECV', { timeout: 60000 })
await page.waitForTimeout(5500)
try {
  await page.waitForFunction(() => {
    const rail = document.querySelector('.doc-select-rail')
    const rows = rail ? rail.querySelectorAll('.dsr-grid tbody tr') : []
    return rows.length > 0 && !(rows.length === 1 && (rows[0].textContent || '').includes('暂无数据'))
  }, undefined, { timeout: 25000 })
} catch { console.log('  (左栏行未就绪)') }
await page.waitForTimeout(1500)

const info = await page.evaluate(() => {
  const visible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length)
  const all = [...document.querySelectorAll('table')]
  const cands = all
    .filter((t) => (t.textContent || '').includes('采购订单行号'))
    .map((t) => ({
      cls: t.className || '(none)',
      parent: t.parentElement?.className || '',
      visible: visible(t),
      w: Math.round(t.getBoundingClientRect().width),
      rows: t.querySelectorAll('tbody tr').length,
    }))
  // 可见的那张
  const target = all.find((t) => (t.textContent || '').includes('采购订单行号') && visible(t) && t.querySelectorAll('tbody tr').length > 0)
  if (!target) return { found: false, cands }
  const ths = [...target.querySelectorAll('thead th')].map((th) => ({
    label: (th.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 12),
    w: Math.round(th.getBoundingClientRect().width),
  }))
  const rows = [...target.querySelectorAll('tbody tr')].filter((tr) => visible(tr)).slice(0, 6)
  const cellInfo = rows.map((tr) => [...tr.querySelectorAll('td')].map((td) => {
    const cell = td.querySelector('.cell') || td
    const cs = getComputedStyle(cell)
    return {
      text: (td.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 26),
      clipped: cell.scrollWidth > cell.clientWidth + 1,
      ws: cs.whiteSpace,
      ov: cs.overflow,
      ell: cs.textOverflow,
      h: Math.round(td.getBoundingClientRect().height),
    }
  }))
  const flat = cellInfo.flat()
  return {
    found: true,
    cands,
    headers: ths,
    clippedCells: flat.filter((x) => x.clipped).map((x) => x.text),
    wsSet: [...new Set(flat.map((x) => x.ws))],
    ovSet: [...new Set(flat.map((x) => x.ov))],
    ellSet: [...new Set(flat.map((x) => x.ell))],
    rowHeights: cellInfo.map((r) => Math.max(...r.map((c) => c.h))),
    firstRow: cellInfo[0] || [],
  }
})

console.log('=== 可见明细表(5173,改后)===')
console.log(JSON.stringify(info, null, 2))
await shot('round-27-local-detail')
await page.cdp('Emulation.clearDeviceMetricsOverride')
await task.finish({ keep: [] })
