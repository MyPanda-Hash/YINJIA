/**
 * round-15.mjs — 诊断「左栏列表没完全显示」的真因(2026-12-02 第二轮用户口径)
 *
 * 用户口径:「我需要的是左边这个能够完全显示出来,而不是点展开按钮。需要下面滑动很麻烦」
 * ⇒ 左栏要**自动宽到把所有列都显示全**(不靠展开、不靠底部横向滚动条/拖宽)。
 *
 * 本轮只量不改:栏宽(内联/计算)、表格自然宽(scrollWidth)、外层可滚动量、每列表头宽、
 * 是否撞到 MAX_W=560 的帽子、窗口宽度。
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
    await page.waitForTimeout(6000)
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
}

const probe = () => ({
  // 以下全在页面里算
})

for (const [hash, tag] of [['#/panelx/list/QC_RECV', 'recv'], ['#/panelx/list/QC_INSP', 'insp']]) {
  await gotoApp(hash)
  const m = await page.evaluate(() => {
    const rail = document.querySelector('.doc-select-rail')
    if (!rail) return { found: false }
    const grid = rail.querySelector('.dsr-grid')
    const table = rail.querySelector('.dsr-grid table')
    const cs = getComputedStyle(rail)
    const ths = [...table.querySelectorAll('thead th')].map((th) => ({
      label: (th.textContent || '').trim(),
      w: Math.round(th.getBoundingClientRect().width),
    }))
    return {
      found: true,
      viewport: { w: window.innerWidth, h: window.innerHeight },
      railInlineWidth: rail.style.width || '(none)',
      railBox: Math.round(rail.getBoundingClientRect().width),
      railComputed: { width: cs.width, maxWidth: cs.maxWidth, minWidth: cs.minWidth, flex: cs.flex },
      grid: { client: grid.clientWidth, scroll: grid.scrollWidth, overflowX: Math.round(grid.scrollWidth - grid.clientWidth) },
      table: { offset: table.offsetWidth, scroll: table.scrollWidth },
      headers: ths,
      headersTotal: ths.reduce((s, t) => s + t.w, 0),
      rows: rail.querySelectorAll('.dsr-grid tbody tr').length,
      count: (rail.querySelector('.dsr-count')?.textContent || '').trim(),
      bodyScrollX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }
  })
  console.log(`=== ${tag} ===`)
  console.log(JSON.stringify(m, null, 2))
  await shot(`round-15-${tag}-rail`)
}

await task.finish({ keep: [] })
