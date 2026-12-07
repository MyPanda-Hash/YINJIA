// round-03: 4 道工序工单(GD-2026-10-0228#3 / 测试账套)→ 选「切炭」→ 填 10 → 提交,看真实结果
const task = await taskSpace('mobile-report-4ops-20261204')
const page = task.page('p1')
const shot = async (path) => {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await page.waitForTimeout(300)
  } catch (e) { console.log('restore skip: ' + e.message) }
  await page.screenshot({ path })
}
const txt = (sel) => `(() => { const el = document.querySelector(${JSON.stringify(sel)}); return el ? (el.textContent||'').replace(/\\s+/g,' ').trim() : '' })()`

// 勾上网络与异常捕获
await page.evaluate(() => {
  window.__net = []
  const of = window.fetch
  window.fetch = async (...a) => {
    const r = await of(...a)
    try {
      const u = String(a[0] && a[0].url ? a[0].url : a[0])
      if (u.includes('/workReport/')) {
        const c = r.clone(); const t = await c.text()
        window.__net.push({ url: u, status: r.status, body: t.slice(0, 800) })
      }
    } catch (e) {}
    return r
  }
  window.__errs = []
  window.addEventListener('error', (e) => window.__errs.push(String(e.message)))
  window.addEventListener('unhandledrejection', (e) => window.__errs.push('rejection: ' + String(e.reason && e.reason.message || e.reason)))
})

// 选「切炭」
await page.evaluate(() => {
  const card = [...document.querySelectorAll('.mp-op')].find((el) => (el.textContent || '').includes('切炭'))
  if (card) card.click()
})
await page.waitForTimeout(600)
let st = await page.evaluate(() => {
  const q = document.querySelector('.mp-qty input')
  const active = document.querySelector('.mp-op.is-active')
  return { active: active ? active.textContent.replace(/\s+/g, ' ').trim() : '', qty: q ? q.value : null }
})
console.log('after pick 切炭: ' + JSON.stringify(st))

// 把数量改成 10
await page.evaluate(() => {
  const el = document.querySelector('.mp-qty input')
  const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  el.focus(); s.call(el, '10'); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); el.blur()
})
await page.waitForTimeout(500)
st = await page.evaluate(() => {
  const q = document.querySelector('.mp-qty input')
  const btns = [...document.querySelectorAll('button')].map((b) => ({ t: (b.textContent || '').trim(), d: b.disabled })).filter((x) => x.t)
  return { qty: q ? q.value : null, warn: (document.querySelector('.mp-warn') || {}).textContent || '', btns }
})
console.log('after set 10: ' + JSON.stringify(st, null, 2))

// 提交
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '提交报工')
  if (btn && !btn.disabled) btn.click()
})
await page.waitForTimeout(6000)

const res = await page.evaluate(() => {
  const t = (el) => el ? (el.textContent || '').replace(/\s+/g, ' ').trim() : ''
  return {
    msgs: [...document.querySelectorAll('.el-message')].map(t),
    dialogs: [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null).map((d) => t(d).slice(0, 500)),
    net: window.__net || [],
    errs: window.__errs || [],
    errTop: t(document.querySelector('.mp-err')),
    cards: [...document.querySelectorAll('.mp-op')].map(t),
    today: [...document.querySelectorAll('.mp-line')].map(t),
  }
})
console.log(JSON.stringify(res, null, 2))
await shot('D:/workspace/yinjia/_scratch/ego-report4/round-03.png')
