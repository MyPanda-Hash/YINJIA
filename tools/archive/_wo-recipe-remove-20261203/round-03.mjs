const task = await taskSpace('wol-recipe-remove-20261203')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/login', { timeout: 30000 })
await page.waitForTimeout(1500)
// 清掉旧会话,回登录页
await page.evaluate(() => { try { localStorage.clear(); sessionStorage.clear() } catch (e) {} })
await page.goto('http://localhost:5173/#/login', { timeout: 30000 })
await page.reload()
await page.waitForTimeout(2500)

const setVal = `(el, v) => {
  const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
}`

await page.evaluate((fnSrc) => {
  const setVal2 = eval('(' + fnSrc + ')')
  const ins = [...document.querySelectorAll('input')]
  setVal2(ins.find((i) => (i.placeholder || '').includes('账号')), 'admin')
  setVal2(ins.find((i) => (i.placeholder || '').includes('密码')), '123456')
}, setVal)
await page.waitForTimeout(2500)

// 打开工厂下拉并选测试库
await page.evaluate(() => {
  const sel = document.querySelector('.el-select')
  if (sel) sel.click()
})
await page.waitForTimeout(1200)
const options = await page.evaluate(() => [...document.querySelectorAll('.el-select-dropdown__item')].map((o) => (o.textContent || '').trim()))
console.log('factory options:', JSON.stringify(options))
await page.evaluate(() => {
  const opt = [...document.querySelectorAll('.el-select-dropdown__item')].find((o) => (o.textContent || '').includes('测试库'))
  if (opt) opt.click()
})
await page.waitForTimeout(800)
const factoryVal = await page.evaluate(() => {
  const inp = [...document.querySelectorAll('.el-select input')].map((i) => i.value)
  return inp
})
console.log('factory input value:', JSON.stringify(factoryVal))
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
  if (btn) btn.click()
})
await page.waitForTimeout(5000)
const afterLogin = await page.evaluate(() => ({ hash: location.hash, head: (document.body.innerText || '').slice(0, 120) }))
console.log('after login:', JSON.stringify(afterLogin))

if (!afterLogin.hash.includes('login')) {
  await page.goto('http://localhost:5173/#/prod/plan/workOrderList', { timeout: 30000 })
  await page.waitForTimeout(5000)
}

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }

const info = await page.evaluate(() => {
  const buttons = [...document.querySelectorAll('.wol-page button')].map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim())
  return {
    hash: location.hash,
    countText: (document.querySelector('.wol-count') || {}).textContent,
    rows: [...document.querySelectorAll('.wol-table .el-table__body tr')].map((tr) => (tr.innerText || '').replace(/\s+/g, ' ').trim()).slice(0, 4),
    hasRecipeButton: buttons.includes('获取混料配方'),
    buttons,
    factoryText: (document.querySelector('[class*="factory"], .topbar, .navbar') || {}).textContent,
  }
})
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/wol-recipe-remove-20261203/round-03-testdb.png', fullPage: false })
console.log('screenshot saved')
await task.finish({ keep: [] })
