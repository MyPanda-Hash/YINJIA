// round-02:登录(测试库) → 扫码混料列表 → 打开 GD-2026-12-0017 #1 → 读分锅卡
const task = await taskSpace('mix-batch-20261209')
const page = await task.newPage()
await page.goto('http://localhost:5173/#/login', { timeout: 30000 })
await page.waitForTimeout(2500)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }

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
  const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
  if (btn) btn.click()
})
await page.waitForTimeout(5000)

await page.goto('http://localhost:5173/#/panelx/list/MOBILE_MIX_SCAN', { timeout: 30000 })
await page.waitForTimeout(3000)
const list = await page.evaluate(() => ({
  hash: location.hash,
  body: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 1200),
}))
console.log(JSON.stringify(list, null, 2))

await page.goto('http://localhost:5173/#/panelx/list/MOBILE_MIX_SCAN/doc?wo=GD-2026-12-0017&line=1', { timeout: 30000 })
await page.waitForTimeout(3500)
const doc = await page.evaluate(() => ({
  hash: location.hash,
  cards: [...document.querySelectorAll('.mp-card')].map((c) => (c.innerText || '').replace(/\s+/g, ' ').trim()).slice(0, 8),
  lines: [...document.querySelectorAll('.mp-line')].map((l) => (l.innerText || '').replace(/\s+/g, ' ').trim()),
  btn: [...document.querySelectorAll('button')].map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean),
}))
console.log(JSON.stringify(doc, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-mix-batch-20261209/round-02.png', fullPage: true })
await task.finish({ keep: [] })

