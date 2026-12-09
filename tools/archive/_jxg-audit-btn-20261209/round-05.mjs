// round-05:现场 8090 实测 —— 组织架构里 jxg(蒋小刚) 到底挂哪个角色
const task = await taskSpace('audit-btn-20261216')
const page = await task.newPage()
await page.goto('http://36.140.66.163:8090/', { timeout: 60000 })
await page.waitForTimeout(6000)

const atLogin = await page.evaluate(() => /登录|账号/.test(document.body.innerText) && !document.querySelector('.panelx-list, .layout'))
let loginTried = false
if (atLogin) {
  loginTried = true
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
  await page.waitForTimeout(8000)
}

await page.goto('http://36.140.66.163:8090/#/sys/org', { timeout: 60000 })
await page.waitForTimeout(8000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }

const out = await page.evaluate(() => {
  const txt = document.body.innerText
  const i = txt.indexOf('jxg')
  const j = txt.indexOf('蒋小刚')
  const rows = [...document.querySelectorAll('tr')]
    .map((tr) => (tr.innerText || '').replace(/\s+/g, ' ').trim())
    .filter((t) => t.includes('jxg') || t.includes('蒋小刚'))
  return {
    hash: location.hash,
    user: JSON.parse(localStorage.getItem('mes_user') || '{}').userName,
    loginTried: true,
    aroundJxg: i >= 0 ? txt.slice(Math.max(0, i - 200), i + 200) : null,
    aroundName: j >= 0 ? txt.slice(Math.max(0, j - 200), j + 200) : null,
    rows,
    hasLoginPage: /进入系统/.test(txt),
  }
})
console.log(JSON.stringify(out, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/audit-btn-20261216/round-05-org.png' })
