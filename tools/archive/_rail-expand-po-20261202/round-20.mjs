/**
 * round-20.mjs — 在 **8090(正式实例)** 上验收(2026-12-02 第二轮,用户选的「重建 jar 并重启」)
 *
 * 现场窗口 1155×600,正式库。判据:
 *   ① 左栏横向滚动量 = 0、每列表头右边缘都落在栏内(「左边能完全显示出来」);
 *   ② 栏头有「⤢ 展开」按钮(保留,但不再是必须);
 *   ③ 采购订单号多单只印一个 + `...`(正式库 SL-2026-11-0002 = YJ-20261110-03、YJ-20261109-03)。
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
await page.waitForTimeout(600)

/** 登录:工厂下拉里挑「正式库」(YINJIA-MES,不含「测试」) */
async function login8080() {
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
  // 打开工厂下拉,按文字挑正式库
  const opened = await page.evaluate(() => {
    const sel = document.querySelector('.el-select')
    if (!sel) return false
    sel.click()
    return true
  })
  await page.waitForTimeout(900)
  const picked = await page.evaluate(() => {
    const items = [...document.querySelectorAll('.el-select-dropdown__item')]
    if (!items.length) return null
    const texts = items.map((i) => (i.textContent || '').trim())
    const formal = items.find((i) => {
      const t = (i.textContent || '').trim()
      return /YINJIA-MES/.test(t) && !/测试/.test(t)
    })
    const el = formal || items[0]
    el.click()
    return (el.textContent || '').trim()
  })
  console.log('  opened=', opened, ' factory=', picked)
  await page.waitForTimeout(500)
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(6500)
}

await page.goto('http://127.0.0.1:8090/#/login', { timeout: 40000 })
await page.waitForTimeout(3000)
const atLogin = await page.evaluate(() => !!document.querySelector('input[placeholder*="密码"]'))
console.log('at login =', atLogin)
if (atLogin) await login8080()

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
    return { text: (td?.textContent || '').trim(), title: td?.getAttribute('title') || '' }
  }).filter((x) => x.text)
  return {
    viewport: { w: window.innerWidth, h: window.innerHeight },
    factory: (document.querySelector('.topbar')?.innerText || '').replace(/\s+/g, ' ').slice(0, 40),
    railW: Math.round(rail.getBoundingClientRect().width),
    cap: Math.round(window.innerWidth * 0.62),
    overflowX: Math.round(grid.scrollWidth - grid.clientWidth),
    cols,
    allInside: cols.every((c) => c.inside),
    expandBtn: !!rail.querySelector('.dsr-expand'),
    rows: rail.querySelectorAll('.dsr-grid tbody tr').length,
    count: (rail.querySelector('.dsr-count')?.textContent || '').trim(),
    poSample: poCells.slice(0, 6),
    poTruncated: poCells.filter((x) => x.text.endsWith('...')),
  }
})

for (const [hash, tag] of [['#/panelx/list/QC_RECV', 'recv'], ['#/panelx/list/QC_INSP', 'insp']]) {
  await page.goto('http://127.0.0.1:8090/?mobile=0' + hash, { timeout: 40000 })
  await page.waitForTimeout(3500)
  if (await page.evaluate(() => !!document.querySelector('input[placeholder*="密码"]'))) await login8080()
  await page.goto('http://127.0.0.1:8090/?mobile=0' + hash, { timeout: 40000 })
  await page.waitForTimeout(4500)
  try {
    await page.waitForFunction(() => {
      const rail = document.querySelector('.doc-select-rail')
      const rows = rail ? rail.querySelectorAll('.dsr-grid tbody tr') : []
      return rows.length > 0 && !(rows.length === 1 && (rows[0].textContent || '').includes('暂无数据'))
    }, undefined, { timeout: 25000 })
  } catch { console.log('  (行未就绪)') }
  await page.waitForTimeout(800)
  const m = await measure()
  console.log(`=== ${tag} @8090 1155×600 ===`)
  console.log(JSON.stringify(m, null, 2))
  console.log(`判定:${m.overflowX <= 1 && m.allInside ? 'PASS 无横滑、列全在' : 'FAIL'}`)
  await shot(`round-20-${tag}-8090-1155`)
}

await page.cdp('Emulation.clearDeviceMetricsOverride')
await page.waitForTimeout(400)
await task.finish({ keep: [] })
