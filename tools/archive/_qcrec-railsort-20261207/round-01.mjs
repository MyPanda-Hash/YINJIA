const task = await taskSpace('qcrec-railsort-20261207')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/QC_RECV', { timeout: 40000 })
await page.waitForTimeout(6000)

// 会话过期 ⇒ 自动登录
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
  await page.waitForTimeout(5000)
  await page.goto('http://localhost:5173/#/panelx/list/QC_RECV', { timeout: 40000 })
  await page.waitForTimeout(6000)
}

const dump = async () => page.evaluate(() => {
  const rail = document.querySelector('.doc-select-rail')
  const sel = rail ? rail.querySelector('.dsr-sort') : null
  const rows = [...(rail ? rail.querySelectorAll('.dsr-grid tbody tr') : [])]
    .slice(0, 6)
    .map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.innerText || '').replace(/\s+/g, ' ').trim()))
  return {
    hash: location.hash,
    railTitle: rail ? (rail.querySelector('.dsr-title')?.innerText || '') : null,
    hasRail: !!rail,
    sortControl: sel ? sel.outerHTML.slice(0, 400) : null,
    sortText: sel ? (sel.innerText || '').replace(/\s+/g, ' ').trim() : null,
    count: rail ? (rail.querySelector('.dsr-count-text')?.innerText || '').replace(/\s+/g, ' ').trim() : null,
    firstRows: rows,
  }
})

console.log('BEFORE', JSON.stringify(await dump(), null, 2))

// 切到「未处理优先」
const sel = await page.$('.doc-select-rail .dsr-sort')
if (sel) {
  await sel.click()
  await page.waitForTimeout(600)
  const opt = await page.evaluate(() => {
    const items = [...document.querySelectorAll('.el-select-dropdown__item')]
    const t = items.find((i) => (i.innerText || '').includes('未处理优先'))
    if (t) t.click()
    return items.map((i) => (i.innerText || '').trim())
  })
  console.log('OPTIONS', JSON.stringify(opt))
  await page.waitForTimeout(4000)
  console.log('AFTER', JSON.stringify(await dump(), null, 2))
}

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(600)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/qcrec-railsort-20261207/round-01.png' })
console.log('screenshot done')
