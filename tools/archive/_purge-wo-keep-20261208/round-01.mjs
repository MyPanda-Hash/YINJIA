const task = await taskSpace('wo-purge-20261208')
const page = task.page('p1')

async function restoreWindow() {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await page.waitForTimeout(600)
  } catch (e) { console.log('restore skip: ' + e.message) }
}

await page.goto('http://36.140.66.163:8090/#/prod/plan/workOrderList', { timeout: 40000 })
await page.waitForTimeout(6000)

const loginState = await page.evaluate(() => ({
  hash: location.hash,
  hasAccount: !!document.querySelector('input[placeholder*="账号"]'),
  hasPassword: !!document.querySelector('input[placeholder*="密码"]'),
  text: (document.body.innerText || '').slice(0, 200),
}))
console.log('LOGIN-STATE ' + JSON.stringify(loginState))

if (loginState.hasAccount && loginState.hasPassword) {
  await page.evaluate(() => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v)
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const ins = [...document.querySelectorAll('input')]
    setVal(ins.find((i) => (i.placeholder || '').includes('账号')), 'admin')
    setVal(ins.find((i) => (i.placeholder || '').includes('密码')), '123456')
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(6000)
  await page.goto('http://36.140.66.163:8090/#/prod/plan/workOrderList', { timeout: 40000 })
  await page.waitForTimeout(6000)
}

const info = await page.evaluate(() => {
  const t = document.body.innerText || ''
  const m = t.match(/共有数据[：:]\s*(\d+)/)
  const rows = [...document.querySelectorAll('.el-table__body-wrapper tbody tr')]
  return {
    hash: location.hash,
    total: m ? Number(m[1]) : null,
    rowCount: rows.length,
    rows: rows.slice(0, 5).map((r) => (r.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 220)),
    head: t.slice(0, 160),
  }
})
console.log('PAGE-INFO ' + JSON.stringify(info, null, 2))

await restoreWindow()
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-purge-20261208/round-01-workorder-list.png' })
console.log('SHOT-OK')
await task.finish({ keep: [] })
