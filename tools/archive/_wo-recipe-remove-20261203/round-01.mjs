const task = await taskSpace('wol-recipe-remove-20261203')
const page = task.page('p1')
const login = async () => {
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
}

await page.goto('http://localhost:5173/#/prod/plan/workOrderList', { timeout: 30000 })
await page.waitForTimeout(4000)

const isLogin = await page.evaluate(() => location.hash.includes('login') || !!document.querySelector('.login-card, .login-page, [class*="login"]'))
if (isLogin) {
  console.log('login page detected, auto login')
  await login()
  await page.goto('http://localhost:5173/#/prod/plan/workOrderList', { timeout: 30000 })
  await page.waitForTimeout(4000)
}

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }

const info = await page.evaluate(() => {
  const pageEl = document.querySelector('.wol-page')
  const buttons = [...document.querySelectorAll('.wol-page button')].map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim())
  const bar = pageEl ? [...pageEl.children].map((c) => c.className) : []
  return {
    hash: location.hash,
    hasPage: !!pageEl,
    buttons,
    bar,
    hasRecipeButton: buttons.includes('获取混料配方'),
    hasRecipeDialog: !!document.querySelector('.el-dialog'),
    bodyHead: (document.body.innerText || '').slice(0, 200),
  }
})
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/wol-recipe-remove-20261203/round-01.png', fullPage: false })
console.log('screenshot saved')
await task.finish({ keep: [] })
