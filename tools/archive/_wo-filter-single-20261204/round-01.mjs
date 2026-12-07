const task = await taskSpace('wo-filter-single-20261204')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/prod/plan/workOrderList', { timeout: 40000 })
await page.waitForTimeout(4500)

// 会话过期就自动登录(admin/123456,登录工厂默认 YJ)
const needLogin = await page.evaluate(() => !!document.querySelector('input[placeholder*="账号"], input[placeholder*="密码"]'))
if (needLogin) {
  await page.evaluate(() => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v)
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const ins = [...document.querySelectorAll('input')]
    const acc = ins.find((i) => (i.placeholder || '').includes('账号'))
    const pwd = ins.find((i) => (i.placeholder || '').includes('密码'))
    if (acc) setVal(acc, 'admin')
    if (pwd) setVal(pwd, '123456')
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(6000)
  await page.goto('http://localhost:5173/#/prod/plan/workOrderList', { timeout: 40000 })
  await page.waitForTimeout(5000)
}

// 打开筛选弹层
const opened = await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.wol-filter-btn')][0]
  if (!btn) return { ok: false, why: 'no .wol-filter-btn', hash: location.hash }
  const r = btn.getBoundingClientRect()
  return { ok: true, text: btn.innerText.trim(), rect: [r.x, r.y, r.width, r.height], hash: location.hash }
})
console.log('button:', JSON.stringify(opened))

if (opened.ok) {
  await page.click('.wol-filter-btn', { label: '打开筛选' })
  await page.waitForTimeout(1200)
  const pop = await page.evaluate(() => {
    const el = document.querySelector('.wol-filter-pop') || document.querySelector('.el-popover')
    if (!el) return { ok: false, bodyHas: document.body.innerText.slice(0, 200) }
    const groups = [...el.querySelectorAll('.wol-filter-group')].length
    const chips = [...el.querySelectorAll('.el-radio-button__inner')].map((b) => ({
      t: (b.textContent || '').trim(),
      checked: b.closest('.el-radio-button').classList.contains('is-active'),
      x: Math.round(b.getBoundingClientRect().x),
      y: Math.round(b.getBoundingClientRect().y),
      w: Math.round(b.getBoundingClientRect().width),
    }))
    const box = el.getBoundingClientRect()
    return {
      ok: true,
      groups,
      chips,
      popRect: [Math.round(box.x), Math.round(box.y), Math.round(box.width), Math.round(box.height)],
      text: el.innerText.replace(/\s+/g, ' ').trim(),
      footer: (el.querySelector('.wol-filter-foot') || {}).innerText,
    }
  })
  console.log('popover:', JSON.stringify(pop, null, 2))
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await page.waitForTimeout(400)
  } catch (e) {
    console.log('restore skip: ' + e.message)
  }
  await page.screenshot({ path: 'C:/Users/vigna/ego/wo-filter-single-20261204/round-01-popover.png' })
  await page.screenshot({ path: 'C:/Users/vigna/ego/wo-filter-single-20261204/round-01-popover-el.png', selector: '.wol-filter-pop' })
}
