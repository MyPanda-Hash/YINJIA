/**
 * round-07.mjs — 用「多单」真数据验收「只显示一个采购订单号 + ...」(2026-12-02)
 *
 * round-06 扫了 6 页都没命中多单 —— 因为多单那几张(SL-2026-11-0003/0004/0005/0010、IJ-2026-11-0003)
 * 是**草稿**且日期靠中段,肉眼翻页容易漏。本轮直接用左栏「模糊搜索」把它们捞出来(顺带验证搜索没被我改坏):
 *   · 送料暂收单:模糊搜 PO-2026-11-0015 ⇒ 期望 SL-2026-11-0010 那格显示 "PO-2026-11-0015..."
 *   · 来料检验单:模糊搜 PO-2026-11-0003 ⇒ 期望 IJ-2026-11-0003 那格显示 "PO-2026-11-0003..."
 *   · 同时量展开态**可见行数**(本轮把大窗行高收紧后应比上一轮多)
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

async function gotoSafe(hash) {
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
    await page.waitForTimeout(5500)
    await page.goto('http://localhost:5173/?mobile=0' + hash, { timeout: 40000 })
  }
  await page.waitForTimeout(3500)
}

/** 左栏模糊搜索(真点「查找」按钮,不走后台注入) */
async function railSearch(kw) {
  await page.evaluate((k) => {
    const rail = document.querySelector('.doc-select-rail')
    const inp = rail?.querySelector('.dsr-kw input')
    if (!inp) return
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(inp, k)
    inp.dispatchEvent(new Event('input', { bubbles: true }))
    inp.dispatchEvent(new Event('change', { bubbles: true }))
  }, kw)
  await page.waitForTimeout(300)
  const clicked = await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.doc-select-rail .dsr-kw button')][0]
    if (!btn) return false
    btn.click()
    return true
  })
  await page.waitForTimeout(2800)
  return clicked
}

async function railRows() {
  return await page.evaluate(() => {
    const rail = document.querySelector('.doc-select-rail')
    if (!rail) return { found: false }
    const table = rail.querySelector('.dsr-grid table')
    const heads = [...table.querySelectorAll('thead th')].map((th) => (th.textContent || '').trim())
    const rows = [...table.querySelectorAll('tbody tr')].map((tr) =>
      [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').trim()))
    return { found: true, heads, rows, count: (rail.querySelector('.dsr-count')?.textContent || '').trim() }
  })
}

// ═════ 送料暂收单:模糊搜多单 ═════
await gotoSafe('#/panelx/list/QC_RECV')
const searched = await railSearch('PO-2026-11-0015')
let info = await railRows()
const poIdx = info.heads.indexOf('采购订单号')
console.log('=== ① 送料暂收单 模糊搜 PO-2026-11-0015(点查找=' + searched + ')===')
console.log('共有数据 =', info.count)
console.log('行(勾选, 单号, 日期, 供应商, 采购订单号, ...):')
for (const r of info.rows) console.log('  ' + JSON.stringify(r))
console.log('采购订单号列 =', info.rows.map((r) => r[poIdx]))
await shot('round-07-recv-multi-po')

// 该行展开看一眼
await page.evaluate(() => {
  const btn = document.querySelector('.doc-select-rail .dsr-head-ops .dsr-coll[title="展开"]')
  if (btn) btn.click()
})
await page.waitForTimeout(900)
const vis = await page.evaluate(() => {
  const rail = document.querySelector('.doc-select-rail.expanded')
  const grid = rail?.querySelector('.dsr-grid')
  const rows = rail ? [...rail.querySelectorAll('.dsr-grid tbody tr')] : []
  const visible = rows.filter((tr) => {
    const r = tr.getBoundingClientRect()
    const g = grid.getBoundingClientRect()
    return r.top >= g.top - 1 && r.bottom <= g.bottom + 1
  }).length
  return {
    rows: rows.length,
    visibleRows: visible,
    rowHeight: rows[0] ? Math.round(rows[0].getBoundingClientRect().height) : 0,
    gridH: grid ? Math.round(grid.getBoundingClientRect().height) : 0,
  }
})
console.log('=== 展开态可见行数(搜到 1 条时) ===')
console.log(JSON.stringify(vis, null, 2))
await shot('round-07-recv-multi-po-expanded')
await page.keyboard.press('Escape')
await page.waitForTimeout(600)

// 清空搜索,看大窗一屏能看多少行(50 行/页)
await railSearch('')
info = await railRows()
console.log('=== ① 清空搜索后 共有数据 =', info.count, ' 本页行数 =', info.rows.length, '===')
await page.evaluate(() => {
  const btn = document.querySelector('.doc-select-rail .dsr-head-ops .dsr-coll[title="展开"]')
  if (btn) btn.click()
})
await page.waitForTimeout(900)
const vis50 = await page.evaluate(() => {
  const rail = document.querySelector('.doc-select-rail.expanded')
  const grid = rail?.querySelector('.dsr-grid')
  const rows = rail ? [...rail.querySelectorAll('.dsr-grid tbody tr')] : []
  const g = grid.getBoundingClientRect()
  const visible = rows.filter((tr) => {
    const r = tr.getBoundingClientRect()
    return r.top >= g.top - 1 && r.bottom <= g.bottom + 1
  }).length
  return { rows: rows.length, visibleRows: visible, rowHeight: rows[0] ? Math.round(rows[0].getBoundingClientRect().height) : 0, gridH: Math.round(g.height) }
})
console.log('=== 展开态可见行数(本页 50 行) ===')
console.log(JSON.stringify(vis50, null, 2))
await shot('round-07-recv-expanded-50rows')
await page.keyboard.press('Escape')
await page.waitForTimeout(600)

// ═════ 来料检验单:模糊搜多单 ═════
await gotoSafe('#/panelx/list/QC_INSP')
await railSearch('PO-2026-11-0003')
const info2 = await railRows()
const poIdx2 = info2.heads.indexOf('采购订单号')
console.log('=== ② 来料检验单 模糊搜 PO-2026-11-0003 ===')
console.log('共有数据 =', info2.count)
for (const r of info2.rows) console.log('  ' + JSON.stringify(r))
console.log('采购订单号列 =', info2.rows.map((r) => r[poIdx2]))
await shot('round-07-insp-multi-po')

await task.finish({ keep: [] })
