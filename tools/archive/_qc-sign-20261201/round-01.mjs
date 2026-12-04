// round-01.mjs — 打开 QC_BHC 面板，确认登录态；未登录则用 admin/123456 进系统（正式库 YJ）
const task = await taskSpace('qc-sign-per-section-20261201')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/QC_BHC', { timeout: 30000 })
await page.waitForTimeout(4500)

let st = await page.evaluate(() => ({
  hash: location.hash,
  login: !!document.querySelector('input[placeholder*="账号"]'),
  body: (document.body.innerText || '').slice(0, 300),
}))
console.log('init', JSON.stringify(st))

if (st.login) {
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
  await page.waitForTimeout(5000)
  await page.goto('http://localhost:5173/#/panelx/list/QC_BHC', { timeout: 30000 })
  await page.waitForTimeout(5000)
  st = await page.evaluate(() => ({ hash: location.hash, login: !!document.querySelector('input[placeholder*="账号"]') }))
  console.log('after-login', JSON.stringify(st))
}

const info = await page.evaluate(() => {
  const txt = (document.body.innerText || '').replace(/\s+/g, ' ')
  const rows = [...document.querySelectorAll('.as-row')].map((r) => (r.innerText || '').replace(/\s+/g, ' ').trim())
  return {
    hash: location.hash,
    hasRejectReport: txt.includes('不合格报告单号'),
    headRows: rows.slice(0, 6),
    listRows: [...document.querySelectorAll('.el-table__row')].slice(0, 6).map((r) => (r.innerText || '').replace(/\s+/g, ' ').trim()),
  }
})
console.log(JSON.stringify(info, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-qc-sign-20261201/round-01.png' })
