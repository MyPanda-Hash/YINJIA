/**
 * round-12.mjs — 最终形态取证(2026-12-02,CSD 命中框加大之后)
 *  ① 栏头 ⤢ 尺寸/命中;② 小窗截图;③ 点 ⤢ → 大窗截图;④ Esc 收起;⑤ 来料检验单同样过一遍。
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
    await page.waitForTimeout(5500)
    await page.goto('http://localhost:5173/?mobile=0' + hash, { timeout: 40000 })
  }
  await page.waitForTimeout(4500)
  await page.waitForFunction(() => {
    const rail = document.querySelector('.doc-select-rail')
    const rows = rail ? rail.querySelectorAll('.dsr-grid tbody tr') : []
    return rows.length > 0 && !(rows.length === 1 && (rows[0].textContent || '').includes('暂无数据'))
  }, undefined, { timeout: 25000 }).catch((e) => console.log('wait rows timeout'))
}

for (const [hash, tag] of [['#/panelx/list/QC_RECV', 'recv'], ['#/panelx/list/QC_INSP', 'insp']]) {
  await gotoApp(hash)
  const geo = await page.evaluate(() => {
    const rail = document.querySelector('.doc-select-rail')
    const btn = rail?.querySelector('.dsr-head-ops .dsr-coll[title="展开"]')
    const r = btn?.getBoundingClientRect()
    return {
      title: (rail?.querySelector('.dsr-title')?.textContent || '').trim(),
      count: (rail?.querySelector('.dsr-count')?.textContent || '').trim(),
      expand: r ? { w: Math.round(r.width), h: Math.round(r.height) } : null,
      ops: [...rail.querySelectorAll('.dsr-head-ops .dsr-coll')].map((s) => s.getAttribute('title')),
    }
  })
  console.log(`=== ${tag} 小窗 ===`, JSON.stringify(geo))
  await shot(`round-12-${tag}-rail`)

  await page.click('.doc-select-rail .dsr-head-ops .dsr-coll[title="展开"]')
  await page.waitForTimeout(1100)
  const big = await page.evaluate(() => {
    const rail = document.querySelector('.doc-select-rail.expanded')
    const grid = rail?.querySelector('.dsr-grid')
    const rows = rail ? [...rail.querySelectorAll('.dsr-grid tbody tr')] : []
    const g = grid.getBoundingClientRect()
    const visible = rows.filter((tr) => { const r = tr.getBoundingClientRect(); return r.top >= g.top - 1 && r.bottom <= g.bottom + 1 }).length
    return {
      expanded: !!rail,
      parent: rail ? rail.parentElement.tagName : null,
      box: rail ? { w: Math.round(rail.getBoundingClientRect().width), h: Math.round(rail.getBoundingClientRect().height) } : null,
      rows: rows.length, visible,
      bodyOverflow: document.body.style.overflow,
      ops: rail ? [...rail.querySelectorAll('.dsr-head-ops .dsr-coll')].map((s) => s.getAttribute('title')) : [],
    }
  })
  console.log(`=== ${tag} 大窗 ===`, JSON.stringify(big))
  await shot(`round-12-${tag}-expanded`)

  await page.keyboard.press('Escape')
  await page.waitForTimeout(700)
  console.log(`=== ${tag} Esc 之后 ===`, JSON.stringify(await page.evaluate(() => ({
    stillExpanded: !!document.querySelector('.doc-select-rail.expanded'),
    bodyOverflow: document.body.style.overflow,
  }))))
}

await task.finish({ keep: [] })
