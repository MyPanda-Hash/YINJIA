const task = await taskSpace('qcrec-railsort-20261207')
const page = await task.newPage()
await page.goto('http://127.0.0.1:8090/#/panelx/list/QC_RECV', { timeout: 40000 })
await page.waitForTimeout(7000)
if (await page.evaluate(() => location.hash.includes('/login'))) {
  await page.evaluate(() => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const ins = [...document.querySelectorAll('input')]
    setVal(ins.find((i) => (i.placeholder || '').includes('账号')), 'admin')
    setVal(ins.find((i) => (i.placeholder || '').includes('密码')), '123456')
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(6000)
  await page.goto('http://127.0.0.1:8090/#/panelx/list/QC_RECV', { timeout: 40000 })
  await page.waitForTimeout(7000)
}
console.log('8090', JSON.stringify(await page.evaluate(() => {
  const rail = document.querySelector('.doc-select-rail')
  const sel = rail ? rail.querySelector('.dsr-sort') : null
  return {
    railTitle: rail ? (rail.querySelector('.dsr-title')?.innerText || '') : null,
    sortText: sel ? (sel.innerText || '').replace(/\s+/g, ' ').trim() : null,
    count: rail ? (rail.querySelector('.dsr-count-text')?.innerText || '').replace(/\s+/g, ' ').trim() : null,
  }
}), null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(600)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/qcrec-railsort-20261207/round-03-8090.png' })
console.log('screenshot done')
