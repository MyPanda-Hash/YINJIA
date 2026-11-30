/**
 * round-29.mjs — 精确量「送料暂收单明细表」的格子是否还被省略(2026-11-30)
 *
 * 上一轮量错了表(el-table 把表头/表体拆两张,页面上还有别的 el-table)。
 * 本轮按「.el-table 的表头文本里含『采购订单行号』」定位明细表,量它的 body 单元格;
 * 并把它滚到视口内截图取证。
 */
const task = await taskSpace('rail-expand-po-20261202')
const page = task.page('p1')
const OUT = 'C:/Users/Lenovo/ego/rail-expand-po-20261202'
const BASE = process.env.RAIL_BASE || 'http://localhost:5173'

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
    await page.evaluate(() => {
      const list = [...document.querySelectorAll('.el-select-dropdown__item')]
      const formal = list.find((i) => /YINJIA-MES/.test(i.textContent || '') && !/测试/.test(i.textContent || ''))
      ;(formal || list[0])?.click()
    })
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
await page.waitForTimeout(6000)
try {
  await page.waitForFunction(() => {
    const rail = document.querySelector('.doc-select-rail')
    const rows = rail ? rail.querySelectorAll('.dsr-grid tbody tr') : []
    return rows.length > 0 && !(rows.length === 1 && (rows[0].textContent || '').includes('暂无数据'))
  }, undefined, { timeout: 25000 })
} catch { console.log('  (左栏行未就绪)') }
await page.waitForTimeout(1500)

// 把明细表滚到视口内
await page.evaluate(() => {
  const tables = [...document.querySelectorAll('.el-table')]
  const t = tables.find((el) => (el.querySelector('.el-table__header')?.textContent || '').includes('采购订单行号'))
  if (t) t.scrollIntoView({ block: 'center' })
})
await page.waitForTimeout(900)

const info = await page.evaluate(() => {
  const tables = [...document.querySelectorAll('.el-table')]
  const host = tables.find((el) => (el.querySelector('.el-table__header')?.textContent || '').includes('采购订单行号'))
  if (!host) return { found: false, tableCount: tables.length }
  const ths = [...host.querySelectorAll('.el-table__header th')].map((th) => ({
    label: (th.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 16),
    w: Math.round(th.getBoundingClientRect().width),
  }))
  const rows = [...host.querySelectorAll('.el-table__body tr')].slice(0, 8)
  const cellInfo = rows.map((tr) => [...tr.querySelectorAll('td')].map((td) => {
    const cell = td.querySelector('.cell') || td
    const cs = getComputedStyle(cell)
    const vertical = cs.whiteSpace
    return {
      text: (td.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 28),
      clippedX: cell.scrollWidth > cell.clientWidth + 1,
      overflowX: Math.round(cell.scrollWidth - cell.clientWidth),
      ws: vertical,
      ov: cs.overflow,
      ell: cs.textOverflow,
      h: Math.round(td.getBoundingClientRect().height),
    }
  }))
  const flat = cellInfo.flat()
  return {
    found: true,
    tableW: Math.round(host.getBoundingClientRect().width),
    wrapW: Math.round((host.querySelector('.el-table__body-wrapper')?.getBoundingClientRect().width) || 0),
    headers: ths,
    rows: cellInfo.length,
    clippedCount: flat.filter((x) => x.clippedX).length,
    clippedCells: flat.filter((x) => x.clippedX).map((x) => x.text),
    wsSet: [...new Set(flat.map((x) => x.ws))],
    ovSet: [...new Set(flat.map((x) => x.ov))],
    rowHeights: cellInfo.map((r) => Math.max(...r.map((c) => c.h))),
    firstRow: cellInfo[0] || [],
  }
})

console.log('=== 明细表(' + BASE + ')===')
console.log(JSON.stringify(info, null, 2))
await shot('round-29-detail-' + (BASE.includes('5173') ? 'local' : 'prod'))
await page.cdp('Emulation.clearDeviceMetricsOverride')
await task.finish({ keep: [] })
