const task = await taskSpace('mobile-report-4ops-20261204')
const pages = await task.pages()
const page = pages.find((p) => p.label === 'p2') || pages[0]
// 绕过 index.html 缓存(上次加载的是旧入口 chunk)
await page.goto('http://127.0.0.1:8091/?t=' + Date.now() + '#/panelx/list/MOBILE_REPORT', { timeout: 30000 })
await page.waitForTimeout(4000)
console.log('URL: ' + (await page.url()))
const atLogin = await page.evaluate(() => location.hash.includes('login'))
console.log('login needed: ' + atLogin)
if (atLogin) {
  await page.evaluate(() => {
    const setVal = (el, v) => { const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set; s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })) }
    const ins = [...document.querySelectorAll('input')]
    setVal(ins.find((i) => (i.placeholder || '').includes('账号')), 'admin')
    setVal(ins.find((i) => (i.placeholder || '').includes('密码')), '123456')
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(4500)
  await page.goto('http://127.0.0.1:8091/#/panelx/list/MOBILE_REPORT', { timeout: 30000 })
  await page.waitForTimeout(2500)
}
await page.evaluate(() => {
  const el = [...document.querySelectorAll('input')].find((i) => (i.placeholder || '').includes('工单'))
  if (!el) return
  const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  s.call(el, 'GD-2026-11-0027'); el.dispatchEvent(new Event('input', { bubbles: true }))
})
await page.waitForTimeout(400)
await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').trim() === '查询'); if (b) b.click() })
await page.waitForTimeout(4000)
for (const w of [375, 390, 430]) {
  await page.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: 844, deviceScaleFactor: 2, mobile: true })
  await page.waitForTimeout(1200)
  const m = await page.evaluate(() => {
    const ops = document.querySelector('.mp-ops')
    const cards = [...document.querySelectorAll('.mp-op')]
    return {
      w: window.innerWidth,
      cls: ops ? ops.className : null,
      js: [...document.querySelectorAll('script[src]')].map((s) => s.getAttribute('src'))[0],
      n: cards.length,
      widths: cards.map((c) => Math.round(c.getBoundingClientRect().width)),
      tops: cards.map((c) => Math.round(c.getBoundingClientRect().top)),
      flowH: cards.map((c) => { const f = c.querySelector('.mp-op-flow'); return f ? Math.round(f.getBoundingClientRect().height) : 0 }),
      scrollW: document.documentElement.scrollWidth,
    }
  })
  console.log(JSON.stringify(m))
  await page.screenshot({ path: `D:/workspace/yinjia/_scratch/ego-report4/round-10-${w}.png` })
}
await page.cdp('Emulation.clearDeviceMetricsOverride', {})
