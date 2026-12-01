/**
 * round-26.mjs — 「明细格不省略」验收(2026-11-30,先在本机 5173 源码态看效果)
 *
 * 判据:纸面/表格里的**明细表**逐列量:
 *   ① 每格是否被切(clipped = scrollWidth > clientWidth + 1);
 *   ② 单元格 white-space / text-overflow / overflow 的实际值;
 *   ③ 单号格里能不能读到完整 `SL-2026-11-xxxx`(不是 `SL-2026-11-...`)。
 */
const task = await taskSpace('rail-expand-po-20261202')
const page = task.page('p1')
const OUT = 'C:/Users/Lenovo/ego/rail-expand-po-20261202'
const BASE = process_env_base()

function process_env_base() { return 'http://localhost:5173' }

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
await page.waitForTimeout(5000)
try {
  await page.waitForFunction(() => {
    const rail = document.querySelector('.doc-select-rail')
    const rows = rail ? rail.querySelectorAll('.dsr-grid tbody tr') : []
    return rows.length > 0 && !(rows.length === 1 && (rows[0].textContent || '').includes('暂无数据'))
  }, undefined, { timeout: 25000 })
} catch { console.log('  (左栏行未就绪)') }
await page.waitForTimeout(1200)

const info = await page.evaluate(() => {
  const tables = [...document.querySelectorAll('.detail table, table')]
  const target = tables.find((t) => (t.textContent || '').includes('采购订单行号'))
  if (!target) return { found: false, tables: tables.length }
  const ths = [...target.querySelectorAll('thead th')].map((th) => ({
    label: (th.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 12),
    w: Math.round(th.getBoundingClientRect().width),
  }))
  const rows = [...target.querySelectorAll('tbody tr')].slice(0, 6)
  const cells = rows.map((tr) => [...tr.querySelectorAll('td')].map((td) => {
    const cell = td.querySelector('.cell') || td
    const inner = td.querySelector('.cell-lazy, .cell-locked, .inline-computed-value') || cell
    const cs = getComputedStyle(inner)
    return {
      text: (td.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 24),
      clipped: cell.scrollWidth > cell.clientWidth + 1,
      ws: cs.whiteSpace,
      overflow: cs.overflow,
      ellipsis: cs.textOverflow,
      tdH: Math.round(td.getBoundingClientRect().height),
    }
  }))
  const flat = cells.flat()
  return {
    found: true,
    ths,
    rowCount: rows.length,
    clippedCells: flat.filter((x) => x.clipped).map((x) => x.text),
    sampleRow: cells[0] || [],
    distinctWhiteSpace: [...new Set(flat.map((x) => x.ws))],
    distinctOverflow: [...new Set(flat.map((x) => x.overflow))],
    docNoCell: (cells[0] || [])[0]?.text || '',
  }
})

console.log('=== 5173 明细表(改后)===')
console.log(JSON.stringify(info, null, 2))
await shot('round-26-local-no-ellipsis')
await page.cdp('Emulation.clearDeviceMetricsOverride')
await task.finish({ keep: [] })
