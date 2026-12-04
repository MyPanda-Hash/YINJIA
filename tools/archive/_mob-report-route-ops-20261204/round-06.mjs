// round-06: 新后端(8091)登录 → 手机端工序报工 → 4 道工序
const task = await taskSpace('mobile-report-4ops-20261204')
const pages = await task.pages()
const page = pages.find((p) => p.label === 'p2') || pages[0]
const shot = async (path) => {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await page.waitForTimeout(300)
  } catch (e) { console.log('restore skip: ' + e.message) }
  await page.screenshot({ path })
}

const atLogin = await page.evaluate(() => location.hash.includes('login'))
if (atLogin) {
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
  await page.waitForTimeout(5000)
}
console.log('URL: ' + (await page.url()))

if (!(await page.url()).includes('MOBILE_REPORT')) {
  await page.goto('http://127.0.0.1:8091/#/panelx/list/MOBILE_REPORT', { timeout: 30000 })
  await page.waitForTimeout(3000)
}
console.log('URL2: ' + (await page.url()))

await page.evaluate(() => {
  const el = [...document.querySelectorAll('input')].find((i) => (i.placeholder || '').includes('工单'))
  const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  s.call(el, 'GD-2026-11-0027'); el.dispatchEvent(new Event('input', { bubbles: true }))
})
await page.waitForTimeout(400)
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '查询')
  if (btn) btn.click()
})
await page.waitForTimeout(4000)

const state = await page.evaluate(() => {
  const t = (el) => (el ? (el.textContent || '').replace(/\s+/g, ' ').trim() : '')
  return {
    wo: t(document.querySelector('.mp-wo-no')),
    route: [...document.querySelectorAll('.mp-kv')].map(t).filter((x) => x.includes('工艺路线') || x.includes('排产') || x.includes('当前工序')),
    cards: [...document.querySelectorAll('.mp-op')].map(t),
    qty: (document.querySelector('.mp-qty input') || {}).value,
    submitDisabled: (() => { const b = [...document.querySelectorAll('button')].find((x) => t(x) === '提交报工'); return b ? b.disabled : null })(),
    warn: t(document.querySelector('.mp-warn')),
  }
})
console.log(JSON.stringify(state, null, 2))
await shot('D:/workspace/yinjia/_scratch/ego-report4/round-06.png')
