// round-04: 选「·测试库」工厂 → 登录 → 打开 TCI-2026-11-0006(带检验数据记录单号,已审核只读)
const task = await taskSpace('qc-tcin-paper-20261203')
const page = task.page('p1')
const shot = (name) => `C:/Users/Lenovo/ego/qc-tcin-paper-20261203/${name}`

await page.goto('http://localhost:5173/#/login', { timeout: 40000 })
await page.waitForTimeout(2500)

await page.click('.el-select--large', { label: '打开登录工厂下拉' })
await page.waitForTimeout(900)
console.log('FACTORY OPTIONS:', JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.el-select-dropdown__item')].map((e) => (e.textContent || '').trim()))))
const picked = await page.evaluate(() => {
  const items = [...document.querySelectorAll('.el-select-dropdown__item')]
  const want = items.find((e) => /测试/.test(e.textContent || ''))
  if (!want) return ''
  want.click()
  return (want.textContent || '').trim()
})
console.log('FACTORY PICKED:', picked)
await page.waitForTimeout(600)

await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const ins = [...document.querySelectorAll('input')]
  const acc = ins.find((i) => (i.placeholder || '').includes('登录账号'))
  const pwd = ins.find((i) => (i.placeholder || '').includes('登录密码'))
  if (acc) setVal(acc, 'admin')
  if (pwd) setVal(pwd, '123456')
})
await page.waitForTimeout(400)
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
  if (btn) btn.click()
})
await page.waitForTimeout(6000)
console.log('AFTER LOGIN:', JSON.stringify(await page.evaluate(() => ({
  hash: location.hash,
  factory: localStorage.getItem('mes_factory'),
  header: (document.querySelector('header, .app-header, .topbar') || {}).innerText || '',
}))))

await page.goto('http://localhost:5173/#/panelx/list/QC_TC_IN', { timeout: 40000 })
await page.waitForTimeout(7000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }

console.log('LIST:', JSON.stringify(await page.evaluate(() => ({
  rows: [...document.querySelectorAll('.el-table__row')].slice(0, 6).map((r) => (r.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 120)),
  empty: (document.querySelector('.el-table__empty-text') || {}).innerText || '',
}))))

const opened = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.el-table__row')]
  const row = rows.find((x) => (x.innerText || '').includes('TCI-2026-11-0006'))
  if (!row) return 'no row'
  const cell = row.querySelector('td')
  for (const t of ['mousedown', 'mouseup', 'click']) cell.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window, detail: 1 }))
  return (row.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 120)
})
console.log('ROW OPEN:', opened)
await page.waitForTimeout(6000)

console.log('SHEET:', JSON.stringify(await page.evaluate(() => {
  const sheet = document.querySelector('.approval-sheet')
  if (!sheet) return { err: 'no sheet', body: document.body.innerText.slice(0, 300) }
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  return {
    labels: [...sheet.querySelectorAll('.q-label, .q-dept-name, .q-section-title, .q-signitem-label')].map(txt),
    links: [...sheet.querySelectorAll('.q-doclink')].map((e) => ({ text: txt(e), parent: e.parentElement.className })),
    autoVals: [...sheet.querySelectorAll('.q-auto-val')].map(txt),
    inputs: [...sheet.querySelectorAll('input, textarea')].map((e) => {
      const box = e.closest('.q-value, .q-signitem, .q-signline, .q-dept-sub')
      return { v: String(e.value || '').slice(0, 40), ph: e.placeholder, ro: e.readOnly || e.disabled, near: box ? txt(box).slice(0, 24) : '' }
    }).filter((x) => x.v || x.ph),
  }
})))
await page.screenshot({ path: shot('round-04-sheet-test-db.png') })
console.log('DONE')
