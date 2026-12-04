// round-01: 登录(测试账套 YJ_TEST) → 打开 不合格品处理单(来料) 列表 → 打开 TCI-2026-11-0006 看纸面
const task = await taskSpace('qc-tcin-paper-20261203')
const page = task.page('p1')

const shot = (name) => `C:/Users/Lenovo/ego/qc-tcin-paper-20261203/${name}`

await page.goto('http://localhost:5173/#/login', { timeout: 40000 })
await page.waitForTimeout(3000)
console.log('LOGIN PAGE:', JSON.stringify(await page.evaluate(() => ({
  hash: location.hash,
  inputs: [...document.querySelectorAll('input')].map((i) => i.placeholder || i.type),
  selects: [...document.querySelectorAll('.el-select')].map((s) => (s.textContent || '').replace(/\s+/g, ' ').trim()),
}))))

// 选登录工厂 = 测试库(YJ_TEST),再填账号密码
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
})
await page.waitForTimeout(500)
// 工厂下拉:点开选「YJ_TEST」
try {
  await page.click('.el-select', { label: '打开登录工厂下拉' })
  await page.waitForTimeout(800)
  const opts = await page.evaluate(() => [...document.querySelectorAll('.el-select-dropdown__item')].map((e) => (e.textContent || '').trim()))
  console.log('FACTORY OPTIONS:', JSON.stringify(opts))
  const target = await page.evaluate(() => {
    const items = [...document.querySelectorAll('.el-select-dropdown__item')]
    const want = items.find((e) => /测试/.test(e.textContent || ''))
    if (want) { want.click(); return (want.textContent || '').trim() }
    return ''
  })
  console.log('FACTORY PICKED:', target)
} catch (e) {
  console.log('factory pick skip: ' + e.message)
}
await page.waitForTimeout(500)
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
  if (btn) btn.click()
})
await page.waitForTimeout(6000)
console.log('AFTER LOGIN:', JSON.stringify(await page.evaluate(() => ({ hash: location.hash, who: document.body.innerText.slice(0, 200) }))))

// 进「不合格品处理单(来料)」列表
await page.goto('http://localhost:5173/#/panelx/list/QC_TC_IN', { timeout: 40000 })
await page.waitForTimeout(5000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }

console.log('LIST:', JSON.stringify(await page.evaluate(() => ({
  hash: location.hash,
  head: (document.querySelector('.app-header, .top-bar, .pl-head') || {}).innerText || '',
  rows: [...document.querySelectorAll('.el-table__row')].slice(0, 6).map((r) => (r.innerText || '').replace(/\s+/g, ' ').trim()),
  dbTag: (document.querySelector('.db-tag, .env-tag, .factory-tag') || {}).innerText || '',
}))))

await page.screenshot({ path: shot('round-01-list.png') })

// 打开 TCI-2026-11-0006(双击行)
const opened = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.el-table__row')]
  const r = rows.find((x) => (x.innerText || '').includes('TCI-2026-11-0006'))
  if (!r) return ''
  const cell = r.querySelector('td')
  const ev = (t) => cell.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window, detail: 1 }))
  ev('mousedown'); ev('mouseup'); ev('click')
  return (r.innerText || '').replace(/\s+/g, ' ').trim()
})
console.log('ROW CLICK:', opened)
await page.waitForTimeout(5000)
console.log('SHEET:', JSON.stringify(await page.evaluate(() => {
  const sheet = document.querySelector('.approval-sheet')
  if (!sheet) return { err: 'no sheet' }
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  const labels = [...sheet.querySelectorAll('.q-label, .q-dept-name, .q-section-title')].map((e) => txt(e))
  const links = [...sheet.querySelectorAll('.q-doclink')].map((e) => ({ text: txt(e), parentCls: e.parentElement.className }))
  const vals = [...sheet.querySelectorAll('.q-value')].map((e) => txt(e))
  const inputs = [...sheet.querySelectorAll('.q-value input, .q-value textarea')].map((e) => ({ v: e.value, ph: e.placeholder }))
  return { labels, links, vals, inputs, title: txt(sheet.querySelector('.as-title, .q-title')) }
})))
await page.screenshot({ path: shot('round-02-sheet-ro.png'), fullPage: false })
console.log('DONE')
