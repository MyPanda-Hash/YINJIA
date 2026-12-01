// round-04:登录正式库(登录工厂 = YINJIA-MES,不是测试库)→ 采购订单列表
const task = await taskSpace('merge-pick-kdqty-20261202')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/login', { timeout: 60000 })
await page.waitForTimeout(2500)

const picked = await page.evaluate(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const ins = [...document.querySelectorAll('input')]
  setVal(ins.find((i) => (i.placeholder || '').includes('登录账号')), 'admin')
  setVal(ins.find((i) => (i.placeholder || '').includes('登录密码')), '123456')

  // 登录工厂:点开 el-select,挑「YINJIA-MES」(正式库)——测试库没有金蝶执行量,验不了
  const wrapper = document.querySelector('.el-select__wrapper') || document.querySelector('.el-select')
  if (wrapper) wrapper.click()
  await sleep(900)
  const items = [...document.querySelectorAll('.el-select-dropdown__item')]
  const texts = items.map((e) => (e.textContent || '').replace(/\s+/g, ' ').trim())
  const target = items.find((e) => {
    const t = (e.textContent || '').replace(/\s+/g, ' ').trim()
    return (t === 'YINJIA-MES' || t.startsWith('YINJIA-MES ') || t.endsWith('YINJIA-MES')) && !t.includes('测试')
  })
  if (target) target.click()
  await sleep(500)
  const shown = (document.querySelector('.el-select__selected-item')?.textContent || '').trim()
  return { texts, pickedText: target ? (target.textContent || '').trim() : null, shown }
})
console.log('factory pick: ' + JSON.stringify(picked, null, 2))

await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
  if (btn) btn.click()
})
await page.waitForTimeout(7000)
console.log('hash after login: ' + (await page.evaluate(() => location.hash)))
console.log('factory in topbar: ' + (await page.evaluate(() => {
  const t = document.body.innerText || ''
  const m = t.match(/YINJIA-MES[^\n]{0,12}/)
  return m ? m[0] : '(not found)'
})))

await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 60000 })
await page.waitForTimeout(7000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
const state = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    hash: location.hash,
    btns: [...document.querySelectorAll('button')].map(txt).filter(Boolean).slice(0, 80),
    rows: [...document.querySelectorAll('.el-table__body tbody tr')].length,
  }
})
console.log(JSON.stringify(state, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-kdqty-20261202/round-04.png' })
console.log('shot saved')
