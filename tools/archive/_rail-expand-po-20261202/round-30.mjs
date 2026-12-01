/**
 * round-30.mjs — 多面板扫一遍「明细格无截断」(2026-11-30)
 * 改的是通用明细列宽口径(所有单据明细都会按内容给宽),所以要确认别的面板没被搞坏:
 * 逐面板量 ①被切格数 ②明细表总宽/容器宽 ③行高(是否出现异常折行)。
 */
const task = await taskSpace('rail-expand-po-20261202')
const page = task.page('p1')
const OUT = 'C:/Users/Lenovo/ego/rail-expand-po-20261202'
const BASE = process.env.RAIL_BASE || 'http://localhost:5173'
const PANELS = (process.env.RAIL_PANELS || 'QC_RECV,QC_INSP,PU_ORDER,PURCHASE_IN').split(',')

async function shot(name) {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) {
      await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    }
    await page.waitForTimeout(300)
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
await page.goto(BASE + '/?mobile=0#/panelx/list/' + PANELS[0], { timeout: 60000 })
await page.waitForTimeout(3000)
await loginIfNeeded()

for (const code of PANELS) {
  await page.goto(BASE + '/?mobile=0#/panelx/list/' + code, { timeout: 60000 })
  await page.waitForTimeout(5000)
  try {
    await page.waitForFunction(() => {
      const rows = document.querySelectorAll('.dsr-grid tbody tr, .el-table__body tr')
      return rows.length > 0
    }, undefined, { timeout: 20000 })
  } catch { console.log(`  ${code}: 行未就绪`) }
  await page.waitForTimeout(1200)
  await page.evaluate(() => {
    const tables = [...document.querySelectorAll('.el-table')]
    const t = tables.find((el) => (el.querySelector('.el-table__header')?.textContent || '').length > 0 && el.querySelector('.el-table__body tr'))
    if (t) t.scrollIntoView({ block: 'center' })
  })
  await page.waitForTimeout(600)
  const m = await page.evaluate(() => {
    // 取「列数最多」的那个 el-table(明细),报表/档案页也一样能看
    const hosts = [...document.querySelectorAll('.el-table')].filter((el) => el.querySelector('.el-table__body tr'))
    if (!hosts.length) return { found: false }
    let host = hosts[0]
    let maxCols = 0
    for (const h of hosts) {
      const n = h.querySelectorAll('.el-table__header th').length
      if (n > maxCols) { maxCols = n; host = h }
    }
    const ths = [...host.querySelectorAll('.el-table__header th')].map((th) => ({
      label: (th.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 12),
      w: Math.round(th.getBoundingClientRect().width),
    }))
    const rows = [...host.querySelectorAll('.el-table__body tr')].slice(0, 10)
    const cells = rows.flatMap((tr) => [...tr.querySelectorAll('td')].map((td) => {
      const cell = td.querySelector('.cell') || td
      const cs = getComputedStyle(cell)
      return {
        text: (td.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 24),
        clipped: cell.scrollWidth > cell.clientWidth + 1,
        ws: cs.whiteSpace,
        h: Math.round(td.getBoundingClientRect().height),
      }
    }))
    const wrap = host.querySelector('.el-table__body-wrapper')
    return {
      found: true,
      cols: ths.length,
      tableW: Math.round(host.getBoundingClientRect().width),
      wrapW: Math.round(wrap ? wrap.getBoundingClientRect().width : 0),
      clipped: cells.filter((x) => x.clipped).map((x) => x.text),
      clippedCount: cells.filter((x) => x.clipped).length,
      maxRowH: Math.max(...cells.map((x) => x.h)),
      wsSet: [...new Set(cells.map((x) => x.ws))],
      headers: ths.slice(0, 14),
    }
  })
  console.log(`=== ${code} ===`)
  console.log(JSON.stringify(m, null, 2))
  await shot('round-30-' + code)
}

await page.cdp('Emulation.clearDeviceMetricsOverride')
await task.finish({ keep: [] })
