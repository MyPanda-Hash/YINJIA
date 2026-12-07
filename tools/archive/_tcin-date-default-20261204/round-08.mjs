const task = await taskSpace('tcin-date-default-20261204')
const page = task.page('p1')

// 8090 = 打包版(jar 内 static),验证同一改动在这里也生效
await page.goto('http://127.0.0.1:8090/#/login', { timeout: 40000 })
await page.waitForTimeout(3000)

const setVal = async (ph, v) => {
  await page.evaluate(({ ph, v }) => {
    const el = [...document.querySelectorAll('input')].find((i) => (i.placeholder || '').includes(ph))
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setter.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }, { ph, v })
}
const selects = await page.evaluate(() => [...document.querySelectorAll('.el-select')].map((s, i) => ({ i, text: (s.textContent || '').replace(/\s+/g, ' ').trim() })))
console.log('selects: ' + JSON.stringify(selects))
await setVal('登录账号', 'admin')
await setVal('登录密码', '123456')
const fIdx = selects.findIndex((s) => s.text.includes('YINJIA-MES'))
await page.evaluate((idx) => {
  const s = document.querySelectorAll('.el-select')[idx]
  const trigger = s.querySelector('.el-select__wrapper') || s
  trigger.dispatchEvent(new MouseEvent('click', { bubbles: true }))
}, fIdx)
await page.waitForTimeout(700)
const hit = await page.evaluate(() => [...document.querySelectorAll('.el-select-dropdown__item')].findIndex((o) => (o.textContent || '').trim() === 'YINJIA-MES'))
if (hit >= 0) await page.evaluate((hit) => {
  [...document.querySelectorAll('.el-select-dropdown__item')][hit].dispatchEvent(new MouseEvent('click', { bubbles: true }))
}, hit)
await page.waitForTimeout(500)
await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').includes('进入系统'))
  if (b) b.click()
})
await page.waitForTimeout(6000)
console.log('hash: ' + (await page.evaluate(() => location.hash)))

await page.goto('http://127.0.0.1:8090/#/panelx/list/QC_TC_IN', { timeout: 40000 })
await page.waitForTimeout(6000)
const clicked = await page.evaluate(() => {
  const cell = [...document.querySelectorAll('.dsr-no')].find((el) => (el.textContent || '').trim() === 'TCI-2026-10-0001')
  if (!cell) return false
  cell.closest('tr').dispatchEvent(new MouseEvent('click', { bubbles: true }))
  return true
})
await page.waitForTimeout(5000)
const out = await page.evaluate(() => {
  const inputs = [...document.querySelectorAll('.q-date-in input')].slice(0, 3).map((i) => i.value)
  return { clicked: true, firstThreeDateInputs: inputs, total: document.querySelectorAll('.dsr-no').length }
})
console.log('draft clicked: ' + clicked)
console.log(JSON.stringify(out))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/vigna/ego/tcin-date-20261204/round-08-8090.png' })
