/**
 * round-14.mjs — 栏头「⤢ 展开」改成带边框文字按钮后的取证(2026-12-02)
 * ① 按钮尺寸/命中;② 小窗截图;③ 点它开大窗;④ Esc 关。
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

await page.goto('http://localhost:5173/?mobile=0#/panelx/list/QC_RECV', { timeout: 40000 })
await page.waitForTimeout(4000)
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
  await page.goto('http://localhost:5173/?mobile=0#/panelx/list/QC_RECV', { timeout: 40000 })
  await page.waitForTimeout(3000)
}
try {
  await page.waitForFunction(() => {
    const rail = document.querySelector('.doc-select-rail')
    const rows = rail ? rail.querySelectorAll('.dsr-grid tbody tr') : []
    return rows.length > 0 && !(rows.length === 1 && (rows[0].textContent || '').includes('暂无数据'))
  }, undefined, { timeout: 25000 })
} catch { console.log('rows 未取到(继续拍栏头)') }

const geo = await page.evaluate(() => {
  const rail = document.querySelector('.doc-select-rail')
  const btn = rail?.querySelector('.dsr-expand')
  const r = btn?.getBoundingClientRect()
  const mid = r ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null
  return {
    title: (rail?.querySelector('.dsr-title')?.textContent || '').trim(),
    count: (rail?.querySelector('.dsr-count')?.textContent || '').trim(),
    btnText: btn ? (btn.textContent || '').trim() : null,
    btnTitle: btn ? btn.getAttribute('title') : null,
    box: r ? { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) } : null,
    hitOk: mid === btn || btn?.contains(mid),
    titleClipped: (() => { const t = rail?.querySelector('.dsr-title'); return t ? t.scrollWidth > t.clientWidth + 1 : null })(),
  }
})
console.log('=== 栏头(展开按钮)===')
console.log(JSON.stringify(geo, null, 2))
await shot('round-14-recv-rail')

await page.click('.doc-select-rail .dsr-expand')
await page.waitForTimeout(1100)
const big = await page.evaluate(() => {
  const rail = document.querySelector('.doc-select-rail.expanded')
  const btn = rail?.querySelector('.dsr-expand')
  return {
    expanded: !!rail,
    closeText: btn ? (btn.textContent || '').trim() : null,
    box: rail ? { w: Math.round(rail.getBoundingClientRect().width), h: Math.round(rail.getBoundingClientRect().height) } : null,
    bodyOverflow: document.body.style.overflow,
  }
})
console.log('=== 点开后 ===')
console.log(JSON.stringify(big, null, 2))
await shot('round-14-recv-expanded')
await page.keyboard.press('Escape')
await page.waitForTimeout(600)
console.log('Esc 之后 =', JSON.stringify(await page.evaluate(() => ({
  stillExpanded: !!document.querySelector('.doc-select-rail.expanded'),
  bodyOverflow: document.body.style.overflow,
}))))
await task.finish({ keep: [] })
