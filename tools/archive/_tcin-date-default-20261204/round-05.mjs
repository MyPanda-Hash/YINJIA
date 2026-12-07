const task = await taskSpace('tcin-date-default-20261204')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/login', { timeout: 40000 })
await page.waitForTimeout(2500)

// 1) 账号 / 密码
const setVal = async (ph, v) => {
  await page.evaluate(({ ph, v }) => {
    const el = [...document.querySelectorAll('input')].find((i) => (i.placeholder || '').includes(ph))
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setter.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }, { ph, v })
}
await setVal('登录账号', 'admin')
await setVal('登录密码', '123456')

// 2) 登录工厂 → 选正式库 YINJIA-MES
const selects = await page.evaluate(() => [...document.querySelectorAll('.el-select')].map((s, i) => ({ i, text: (s.textContent || '').replace(/\s+/g, ' ').trim() })))
console.log('selects before: ' + JSON.stringify(selects))
const idx = selects.findIndex((s) => s.text.includes('YINJIA-MES'))
await page.evaluate((idx) => {
  const s = document.querySelectorAll('.el-select')[idx]
  const trigger = s.querySelector('.el-select__wrapper') || s
  trigger.dispatchEvent(new MouseEvent('click', { bubbles: true }))
}, idx)
await page.waitForTimeout(800)
const opts = await page.evaluate(() => [...document.querySelectorAll('.el-select-dropdown__item')].map((o) => ({ text: (o.textContent || '').replace(/\s+/g, ' ').trim(), cls: o.className })))
console.log('options: ' + JSON.stringify(opts))
const hit = opts.findIndex((o) => o.text === 'YINJIA-MES')
await page.evaluate((hit) => {
  const items = [...document.querySelectorAll('.el-select-dropdown__item')]
  items[hit].dispatchEvent(new MouseEvent('click', { bubbles: true }))
}, hit)
await page.waitForTimeout(600)
console.log('factory now: ' + JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.el-select')].map((s) => (s.textContent || '').replace(/\s+/g, ' ').trim()))))

// 3) 进入系统
await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').includes('进入系统'))
  b.click()
})
await page.waitForTimeout(5000)
console.log('hash after login: ' + (await page.evaluate(() => location.hash)))
console.log('factory storage: ' + (await page.evaluate(() => localStorage.getItem('mes_factory') || '')))

// 4) 进不合格品处理单(来料)
await page.goto('http://localhost:5173/#/panelx/list/QC_TC_IN', { timeout: 40000 })
await page.waitForTimeout(6000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
const info = await page.evaluate(() => ({
  hash: location.hash,
  factory: (() => { try { return JSON.parse(localStorage.getItem('mes_factory') || '{}').name || '' } catch { return '' } })(),
  railRows: [...document.querySelectorAll('.dsr-row, .doc-select-rail [class*=row]')].map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim()).slice(0, 10),
  total: (document.querySelector('.dsr-meta, .doc-select-rail') || {}).textContent?.replace(/\s+/g, ' ').slice(0, 120) || '',
  bodyHead: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 200),
}))
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/tcin-date-20261204/round-05-panel.png' })
