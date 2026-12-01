/**
 * round-23.mjs — 「展开」已删除的现场验收(2026-12-02 第三轮用户口径「把展开删除掉」)
 *
 * 8090 正式库 / 1155×600 现场窗口。判据:
 *   ① 栏头**没有**任何展开/关闭按钮(`.dsr-expand` 计数 0,`<<` 收起仍在);
 *   ② 左栏仍然零横滑、所有列都在(上一轮的自动宽还在生效);
 *   ③ 采购订单号多单仍是 `...`(SL-2026-11-0002)。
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
await page.waitForTimeout(500)

async function login() {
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
  await page.evaluate(() => {
    const list = [...document.querySelectorAll('.el-select-dropdown__item')]
    const formal = list.find((i) => /YINJIA-MES/.test(i.textContent || '') && !/测试/.test(i.textContent || ''))
    ;(formal || list[0])?.click()
  })
  await page.waitForTimeout(500)
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(6500)
}

const measure = () => page.evaluate(() => {
  const rail = document.querySelector('.doc-select-rail')
  if (!rail) return { found: false }
  const grid = rail.querySelector('.dsr-grid')
  const table = rail.querySelector('.dsr-grid table')
  const railR = Math.round(rail.getBoundingClientRect().right)
  const cols = [...table.querySelectorAll('thead th')].map((th) => ({
    label: (th.textContent || '').trim(),
    inside: Math.round(th.getBoundingClientRect().right) <= railR,
  }))
  const heads = cols.map((c) => c.label)
  const poIdx = heads.indexOf('采购订单号')
  const poCells = [...table.querySelectorAll('tbody tr')].slice(0, 60).map((tr) => {
    const td = tr.querySelectorAll('td')[poIdx]
    return (td?.textContent || '').trim()
  }).filter(Boolean)
  return {
    railW: Math.round(rail.getBoundingClientRect().width),
    cap: Math.round(window.innerWidth * 0.62),
    overflowX: Math.round(grid.scrollWidth - grid.clientWidth),
    allInside: cols.every((c) => c.inside),
    expandBtns: rail.querySelectorAll('.dsr-expand').length,
    headTexts: [...rail.querySelectorAll('.dsr-head span')].map((s) => (s.textContent || '').trim()),
    hasCollapse: !!rail.querySelector('.dsr-coll'),
    bodyOverflow: document.body.style.overflow,
    rows: rail.querySelectorAll('.dsr-grid tbody tr').length,
    count: (rail.querySelector('.dsr-count')?.textContent || '').trim(),
    poTruncated: poCells.filter((t) => t.endsWith('...')),
  }
})

for (const [hash, tag] of [['#/panelx/list/QC_RECV', 'recv'], ['#/panelx/list/QC_INSP', 'insp']]) {
  await page.goto('http://127.0.0.1:8090/?mobile=0' + hash, { timeout: 40000 })
  await page.waitForTimeout(3500)
  if (await page.evaluate(() => !!document.querySelector('input[placeholder*="密码"]'))) await login()
  await page.goto('http://127.0.0.1:8090/?mobile=0' + hash, { timeout: 40000 })
  await page.waitForTimeout(4500)
  try {
    await page.waitForFunction(() => {
      const rail = document.querySelector('.doc-select-rail')
      const rows = rail ? rail.querySelectorAll('.dsr-grid tbody tr') : []
      return rows.length > 0 && !(rows.length === 1 && (rows[0].textContent || '').includes('暂无数据'))
    }, undefined, { timeout: 25000 })
  } catch { console.log('  (行未就绪)') }
  await page.waitForTimeout(700)
  const m = await measure()
  console.log(`=== ${tag} @8090 1155×600 ===`)
  console.log(JSON.stringify(m, null, 2))
  const ok = m.expandBtns === 0 && m.overflowX <= 1 && m.allInside
  console.log(`判定:${ok ? 'PASS 无展开按钮 + 无横滑 + 列全在' : 'FAIL'}`)
  await shot(`round-23-${tag}-no-expand`)
}

// 顺手验一下「点行仍然切单」(展开删掉后别把选单弄坏)
const before = await page.evaluate(() => (document.querySelector('.dsr-grid tbody tr.active td')?.textContent || '').trim())
await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.doc-select-rail .dsr-grid tbody tr')]
  if (rows[1]) rows[1].click()
})
await page.waitForTimeout(2000)
const after = await page.evaluate(() => ({
  activeNo: (document.querySelector('.dsr-grid tbody tr.active td')?.textContent || '').trim(),
  bodyOverflow: document.body.style.overflow,
}))
console.log('点行切单:', JSON.stringify({ before, ...after }))

await page.cdp('Emulation.clearDeviceMetricsOverride')
await task.finish({ keep: [] })
