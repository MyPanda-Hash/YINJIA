/**
 * round-08.mjs — 收口验收(2026-12-02)
 *
 * round-07 的 0 条是搜索口径问题:左栏「模糊搜索」走后端 keyword(命中单号/供应商等,**不含采购订单号**),
 * 所以拿 PO 号搜当然 0 条。本轮改用**单号**搜,直击多单那几张:
 *   · 送料暂收单 搜 SL-2026-11-0010 ⇒ 该行「采购订单号」应显示 PO-2026-11-0015... (库里是 PO-2026-11-0015、PO-2026-11-0016)
 *   · 来料检验单 搜 IJ-2026-11-0003 ⇒ 该行应显示 PO-2026-11-0003... (库里是 PO-2026-11-0003、PO-2026-11-0004)
 *   · 大窗一屏可见行数(行高收紧后)
 *   · 小窗(未展开)一屏可见行数,对比"展开到底方便了多少"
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

async function railSearch(kw) {
  await page.evaluate((k) => {
    const inp = document.querySelector('.doc-select-rail .dsr-kw input')
    if (!inp) return
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(inp, k)
    inp.dispatchEvent(new Event('input', { bubbles: true }))
    inp.dispatchEvent(new Event('change', { bubbles: true }))
  }, kw)
  await page.waitForTimeout(300)
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.doc-select-rail .dsr-kw button')][0]
    if (btn) btn.click()
  })
  await page.waitForTimeout(2800)
}

async function railRows() {
  return await page.evaluate(() => {
    const rail = document.querySelector('.doc-select-rail')
    const table = rail?.querySelector('.dsr-grid table')
    if (!table) return { found: false }
    const heads = [...table.querySelectorAll('thead th')].map((th) => (th.textContent || '').trim())
    const rows = [...table.querySelectorAll('tbody tr')].map((tr) =>
      [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').trim()))
    return { found: true, heads, rows, count: (rail.querySelector('.dsr-count')?.textContent || '').trim() }
  })
}

async function visibleRows() {
  return await page.evaluate(() => {
    const rail = document.querySelector('.doc-select-rail') || document.querySelector('.doc-select-rail.expanded')
    const grid = rail?.querySelector('.dsr-grid')
    if (!grid) return null
    const g = grid.getBoundingClientRect()
    const rows = [...grid.querySelectorAll('tbody tr')]
    const visible = rows.filter((tr) => {
      const r = tr.getBoundingClientRect()
      return r.top >= g.top - 1 && r.bottom <= g.bottom + 1
    }).length
    return {
      expanded: !!document.querySelector('.doc-select-rail.expanded'),
      rows: rows.length,
      visibleRows: visible,
      rowHeight: rows[0] ? Math.round(rows[0].getBoundingClientRect().height) : 0,
      gridH: Math.round(g.height),
    }
  })
}

// ═════ 送料暂收单:单号搜多单 ═════
await gotoSafe('#/panelx/list/QC_RECV')
await railSearch('SL-2026-11-0010')
const info = await railRows()
const poIdx = info.heads.indexOf('采购订单号')
console.log('=== ① 送料暂收单 搜 SL-2026-11-0010 ===')
console.log('共有数据 =', info.count, ' 表头 =', JSON.stringify(info.heads))
for (const r of info.rows) console.log('  行: ' + JSON.stringify(r))
console.log('→ 采购订单号格 =', JSON.stringify(info.rows.map((r) => r[poIdx])))
await shot('round-08-recv-multi-po')

// 小窗可见行数(清搜索、50 行/页)
await railSearch('')
const small = await visibleRows()
console.log('=== ② 小窗(未展开)一屏可见行数 ===')
console.log(JSON.stringify(small, null, 2))
await shot('round-08-recv-small-rail')

// 展开后可见行数
await page.evaluate(() => {
  const btn = document.querySelector('.doc-select-rail .dsr-head-ops .dsr-coll[title="展开"]')
  if (btn) btn.click()
})
await page.waitForTimeout(1000)
const big = await visibleRows()
console.log('=== ③ 大窗(展开)一屏可见行数 ===')
console.log(JSON.stringify(big, null, 2))
await shot('round-08-recv-expanded')
await page.keyboard.press('Escape')
await page.waitForTimeout(600)

// ═════ 来料检验单:单号搜多单 ═════
await gotoSafe('#/panelx/list/QC_INSP')
await railSearch('IJ-2026-11-0003')
const info2 = await railRows()
const poIdx2 = info2.heads.indexOf('采购订单号')
console.log('=== ④ 来料检验单 搜 IJ-2026-11-0003 ===')
console.log('共有数据 =', info2.count, ' 表头 =', JSON.stringify(info2.heads))
for (const r of info2.rows) console.log('  行: ' + JSON.stringify(r))
console.log('→ 采购订单号格 =', JSON.stringify(info2.rows.map((r) => r[poIdx2])))
await shot('round-08-insp-multi-po')

// 全量 13 条?本库 121 条:清搜索看小窗/大窗行数
await railSearch('')
const small2 = await visibleRows()
await page.evaluate(() => {
  const btn = document.querySelector('.doc-select-rail .dsr-head-ops .dsr-coll[title="展开"]')
  if (btn) btn.click()
})
await page.waitForTimeout(1000)
const big2 = await visibleRows()
console.log('=== ⑤ 来料检验单:小窗 vs 大窗可见行数 ===')
console.log(JSON.stringify({ small: small2, big: big2 }, null, 2))
await shot('round-08-insp-expanded')

await task.finish({ keep: [] })
