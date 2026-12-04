// round-05.mjs — 登录页:登录工厂选「YINJIA-MES·测试库」+ admin/123456 → 进入系统
//           然后打开「混料记录」→ 点第一张单 → 抓 17 列纸面
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')

// ① 打开「登录工厂」下拉(页面上第二个 el-select:第一个是语言)
await page.evaluate(() => {
  const sels = [...document.querySelectorAll('.el-select')]
  const factory = sels[sels.length - 1]
  const trigger = factory && (factory.querySelector('.el-select__wrapper') || factory)
  if (trigger) trigger.click()
})
await page.waitForTimeout(1000)
const options = await page.evaluate(() => [...document.querySelectorAll('.el-select-dropdown__item')].map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim()))
console.log('factory options: ' + JSON.stringify(options))

const chose = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const it = [...document.querySelectorAll('.el-select-dropdown__item')].find((el) => txt(el).includes('测试库'))
  if (it) { it.click(); return txt(it) }
  return ''
})
await page.waitForTimeout(800)
console.log('chose: ' + chose)

// ② 填账号密码并登录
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
  const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
  if (btn) btn.click()
})
await page.waitForTimeout(5000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }

const after = await page.evaluate(() => ({ hash: location.hash, head: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 160) }))
console.log('after login: ' + JSON.stringify(after))

// ③ 混料记录面板
await page.goto('http://127.0.0.1:8090/#/panelx/list/WO_MIXING_LIST', { timeout: 60000 })
await page.waitForTimeout(5000)
const docs = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return { count: txt(document.querySelector('.mr-side-count') || {}), docs: [...document.querySelectorAll('.mr-doc')].map(txt).slice(0, 8) }
})
console.log('docs: ' + JSON.stringify(docs, null, 2))

await page.evaluate(() => { const el = document.querySelector('.mr-doc'); if (el) el.click() })
await page.waitForTimeout(3500)
const sheet = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const rows = [...document.querySelectorAll('.mr-sheet tbody tr')]
  return {
    picked: txt(document.querySelector('.mr-picked') || {}),
    paperTitle: txt(document.querySelector('.mr-paper-title') || {}),
    paperCode: txt(document.querySelector('.mr-paper-code') || {}),
    headers: [...document.querySelectorAll('.mr-sheet thead th')].map(txt),
    rowCount: rows.length,
    rows: rows.map((tr) => [...tr.querySelectorAll('td')].map((td) => txt(td) + (td.getAttribute('rowspan') ? `@${td.getAttribute('rowspan')}` : ''))),
  }
})
console.log('sheet: ' + JSON.stringify(sheet, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-paper-20261206/r05-test-panel.png' })
