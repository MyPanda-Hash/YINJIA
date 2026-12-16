const task = await createTaskSpace('qc-insp-rec-rail-20261216')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/QC_INSP_REC', { timeout: 30000 })
await page.waitForTimeout(4000)

// 需要登录时自动登录(admin/123456)
const loggedOut = await page.evaluate(() => !!document.querySelector('input[placeholder*="账号"]'))
if (loggedOut) {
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
  await page.waitForTimeout(4000)
  await page.goto('http://127.0.0.1:8090/#/panelx/list/QC_INSP_REC', { timeout: 30000 })
  await page.waitForTimeout(4000)
}

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }

const info = await page.evaluate(() => {
  const rail = document.querySelector('.doc-select-rail')
  const tabs = [...document.querySelectorAll('.doc-select-rail .dsr-tab')].map((el) => ({
    text: (el.textContent || '').trim(),
    active: el.classList.contains('active'),
  }))
  const rows = [...document.querySelectorAll('.doc-select-rail tbody tr')].slice(0, 5).map((tr) =>
    [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').replace(/\s+/g, ' ').trim()))
  const head = [...document.querySelectorAll('.doc-select-rail thead th')].map((th) => (th.textContent || '').trim())
  const count = (document.querySelector('.doc-select-rail .dsr-count-text')?.textContent || '').replace(/\s+/g, ' ').trim()
  const pager = (document.querySelector('.doc-select-rail .dsr-pager, .doc-select-rail [class*="pager"]')?.textContent || '').replace(/\s+/g, ' ').trim()
  const title = document.querySelector('.panelx-list .tools .doc-chip')?.textContent || ''
  return {
    hash: location.hash,
    hasRail: !!rail,
    tabs,
    head,
    rows,
    count,
    pager,
    title,
    sheetTitle: document.querySelector('.qc-rec-sheet .qr-title')?.textContent || '',
  }
})
console.log(JSON.stringify(info, null, 2))

const shot = await page.screenshot({ path: 'C:/Users/Lenovo/ego/qc-insp-rec-rail-20261216/round-01-todo.png' })
console.log('screenshot=' + shot)
