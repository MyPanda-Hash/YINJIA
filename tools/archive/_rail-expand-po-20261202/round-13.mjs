/**
 * round-13.mjs — 补拍送料暂收单(round-12 撞上 vite 刚重启的瞬态:列表 0 条)
 * 手段:进页面后等 6s,若 0 条就 reload 一次再等;取到行后再拍小窗/大窗。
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

async function waitRows(ms) {
  try {
    await page.waitForFunction(() => {
      const rail = document.querySelector('.doc-select-rail')
      const rows = rail ? rail.querySelectorAll('.dsr-grid tbody tr') : []
      return rows.length > 0 && !(rows.length === 1 && (rows[0].textContent || '').includes('暂无数据'))
    }, undefined, { timeout: ms })
    return true
  } catch { return false }
}

await page.goto('http://localhost:5173/?mobile=0#/panelx/list/QC_RECV', { timeout: 40000 })
await page.waitForTimeout(3000)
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
  await page.waitForTimeout(6000)
  await page.goto('http://localhost:5173/?mobile=0#/panelx/list/QC_RECV', { timeout: 40000 })
  await page.waitForTimeout(3000)
}

let ok = await waitRows(20000)
if (!ok) {
  console.log('第一次没取到行 ⇒ reload 再来')
  await page.reload()
  await page.waitForTimeout(5000)
  ok = await waitRows(25000)
}
const head = await page.evaluate(() => {
  const rail = document.querySelector('.doc-select-rail')
  const btn = rail?.querySelector('.dsr-head-ops .dsr-coll[title="展开"]')
  const r = btn?.getBoundingClientRect()
  const heads = [...(rail?.querySelectorAll('.dsr-grid thead th') || [])].map((th) => (th.textContent || '').trim())
  const poIdx = heads.indexOf('采购订单号')
  const firstRows = [...(rail?.querySelectorAll('.dsr-grid tbody tr') || [])].slice(0, 3).map((tr) =>
    [...tr.querySelectorAll('td')].map((td) => ({ t: (td.textContent || '').trim(), title: td.getAttribute('title') || '' })))
  const rowsNow = firstRows.length
  return {
    rowsReady: rowsNow,
    title: (rail?.querySelector('.dsr-title')?.textContent || '').trim(),
    count: (rail?.querySelector('.dsr-count')?.textContent || '').trim(),
    expandBox: r ? { w: Math.round(r.width), h: Math.round(r.height) } : null,
    heads,
    samples: firstRows.map((cells) => ({ 日期: cells[2]?.t, 供应商: cells[3]?.t, 采购订单号: cells[poIdx]?.t, title: cells[poIdx]?.title })),
  }
})
console.log('=== 送料暂收单 小窗 ===')
console.log(JSON.stringify(head, null, 2))
await shot('round-13-recv-rail')

await page.click('.doc-select-rail .dsr-head-ops .dsr-coll[title="展开"]')
await page.waitForTimeout(1100)
const big = await page.evaluate(() => {
  const rail = document.querySelector('.doc-select-rail.expanded')
  const grid = rail?.querySelector('.dsr-grid')
  const rows = rail ? [...rail.querySelectorAll('.dsr-grid tbody tr')] : []
  const g = grid.getBoundingClientRect()
  const visible = rows.filter((tr) => { const r = tr.getBoundingClientRect(); return r.top >= g.top - 1 && r.bottom <= g.bottom + 1 }).length
  return {
    expanded: !!rail, parent: rail ? rail.parentElement.tagName : null,
    box: rail ? { w: Math.round(rail.getBoundingClientRect().width), h: Math.round(rail.getBoundingClientRect().height) } : null,
    rows: rows.length, visible, bodyOverflow: document.body.style.overflow,
  }
})
console.log('=== 送料暂收单 大窗 ===')
console.log(JSON.stringify(big, null, 2))
await shot('round-13-recv-expanded')
await page.keyboard.press('Escape')
await page.waitForTimeout(600)
console.log('Esc 之后 =', JSON.stringify(await page.evaluate(() => ({
  stillExpanded: !!document.querySelector('.doc-select-rail.expanded'),
  bodyOverflow: document.body.style.overflow,
}))))

await task.finish({ keep: [] })
