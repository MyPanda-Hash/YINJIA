const task = await taskSpace('wol-recipe-remove-20261203')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/login', { timeout: 40000 })
await page.waitForTimeout(3000)

const isLogin = await page.evaluate(() => !!document.querySelector('input') && location.hash.includes('login'))
if (isLogin) {
  await page.evaluate(() => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const ins = [...document.querySelectorAll('input')]
    setVal(ins.find((i) => (i.placeholder || '').includes('账号')), 'admin')
    setVal(ins.find((i) => (i.placeholder || '').includes('密码')), '123456')
  })
  await page.waitForTimeout(2500)
  await page.evaluate(() => { const sel = document.querySelector('.el-select'); if (sel) sel.click() })
  await page.waitForTimeout(1200)
  const opts = await page.evaluate(() => [...document.querySelectorAll('.el-select-dropdown__item')].map((o) => (o.textContent || '').trim()))
  console.log('factory options:', JSON.stringify(opts))
  await page.evaluate(() => {
    const opt = [...document.querySelectorAll('.el-select-dropdown__item')].find((o) => (o.textContent || '').includes('测试库'))
      || [...document.querySelectorAll('.el-select-dropdown__item')][0]
    if (opt) opt.click()
  })
  await page.waitForTimeout(600)
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(6000)
}

await page.goto('http://127.0.0.1:8090/#/sys/org', { timeout: 40000 })
await page.waitForTimeout(6000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }

const info = await page.evaluate(() => {
  const text = document.body.innerText || ''
  const lines = text.split('\n').map((s) => s.trim()).filter(Boolean)
  const woIdx = lines.findIndex((s) => s.includes('生产工单'))
  return {
    hash: location.hash,
    hasRecipeText: text.includes('获取混料配方'),
    recipeContext: (() => {
      const i = lines.findIndex((s) => s.includes('获取混料配方'))
      return i < 0 ? null : lines.slice(Math.max(0, i - 3), i + 4)
    })(),
    woContext: (() => {
      const i = lines.findIndex((s) => s.includes('生产工单') && !s.includes('生产工单页'))
      return i < 0 ? null : lines.slice(Math.max(0, i - 2), i + 20)
    })(),
  }
})
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/wol-recipe-remove-20261203/round-04-org.png', fullPage: false })
console.log('screenshot saved')
await task.finish({ keep: [] })

