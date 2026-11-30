/**
 * round-19.mjs — 收口验证:现场窗口 1155×600 下,两张单的左栏「零横滑、列全在」(2026-12-02 第二轮)
 * 不加任何 mock,用真实的测试库数据;顺带把每一列表头的右边缘都核对一遍。
 */
const task = await taskSpace('rail-expand-po-20261202')
const page = task.page('p1')
const OUT = 'C:/Users/Lenovo/ego/rail-expand-po-20261202'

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

await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1155, height: 600, deviceScaleFactor: 1, mobile: false })
await page.waitForTimeout(700)

async function gotoApp(hash) {
  await page.goto('http://localhost:5173/?mobile=0' + hash, { timeout: 40000 })
  await page.waitForTimeout(3000)
  const atLogin = await page.evaluate(() => !!document.querySelector('input[placeholder*="密码"]'))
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
    await page.waitForTimeout(700)
    const needFactory = await page.evaluate(() => (document.body.innerText || '').includes('请选择登录工厂'))
    if (needFactory) {
      await page.click('.el-select')
      await page.waitForTimeout(700)
      await page.click('.el-select-dropdown__item')
      await page.waitForTimeout(400)
    }
    await page.evaluate(() => {
      const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
      if (btn) btn.click()
    })
    await page.waitForTimeout(6500)
    await page.goto('http://localhost:5173/?mobile=0' + hash, { timeout: 40000 })
  }
  await page.waitForTimeout(4500)
  try {
    await page.waitForFunction(() => {
      const rail = document.querySelector('.doc-select-rail')
      const rows = rail ? rail.querySelectorAll('.dsr-grid tbody tr') : []
      return rows.length > 0 && !(rows.length === 1 && (rows[0].textContent || '').includes('暂无数据'))
    }, undefined, { timeout: 20000 })
  } catch { console.log('  (行未就绪)') }
  await page.waitForTimeout(800)
}

const measure = () => page.evaluate(() => {
  const rail = document.querySelector('.doc-select-rail')
  const grid = rail.querySelector('.dsr-grid')
  const table = rail.querySelector('.dsr-grid table')
  const railR = Math.round(rail.getBoundingClientRect().right)
  const cols = [...table.querySelectorAll('thead th')].map((th) => ({
    label: (th.textContent || '').trim(),
    right: Math.round(th.getBoundingClientRect().right),
    inside: Math.round(th.getBoundingClientRect().right) <= railR,
  }))
  return {
    viewport: { w: window.innerWidth, h: window.innerHeight },
    railW: Math.round(rail.getBoundingClientRect().width),
    cap: Math.round(window.innerWidth * 0.62),
    overflowX: Math.round(grid.scrollWidth - grid.clientWidth),
    cols,
    allInside: cols.every((c) => c.inside),
    rows: rail.querySelectorAll('.dsr-grid tbody tr').length,
    count: (rail.querySelector('.dsr-count')?.textContent || '').trim(),
    sample: [...(table.querySelectorAll('tbody tr')[0]?.querySelectorAll('td') || [])].map((td) => (td.textContent || '').trim()),
  }
})

for (const [hash, tag] of [['#/panelx/list/QC_RECV', 'recv'], ['#/panelx/list/QC_INSP', 'insp']]) {
  await gotoApp(hash)
  const m = await measure()
  console.log(`=== ${tag} @1155×600 ===`)
  console.log(JSON.stringify(m, null, 2))
  console.log(`判定:${m.overflowX <= 1 && m.allInside ? 'PASS 无横向滚动、列全在' : 'FAIL'}`)
  await shot(`round-19-${tag}-1155`)
}

await page.cdp('Emulation.clearDeviceMetricsOverride')
await page.waitForTimeout(500)
await task.finish({ keep: [] })
