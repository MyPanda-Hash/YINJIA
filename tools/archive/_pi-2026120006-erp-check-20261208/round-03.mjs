// 合单生单弹窗「已退回」列验证(2026-12-08) — 单脚本走完:导航→登录→开弹窗→取证
const task = await taskSpace('merge-pick-returned-col-20261208')
const page = task.page('p1')
const log = (...a) => console.log('[ego]', ...a)

await page.goto('http://localhost:5173/', { timeout: 30000 })
await page.waitForTimeout(4000)
log('after goto, hash =', await page.evaluate(() => location.hash))

// 登录(如果需要)
if (await page.evaluate(() => !!document.querySelector('input[placeholder*="账号"]'))) {
  log('login page detected, logging in')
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
  await page.waitForTimeout(7000)
}
log('after login, hash =', await page.evaluate(() => location.hash))

await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 30000 })
await page.waitForTimeout(6000)

const state = await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, '')
  return {
    hash: location.hash,
    buttons: [...document.querySelectorAll('button')].map((b) => norm(b.textContent)).filter(Boolean).slice(0, 50),
    rows: document.querySelectorAll('tbody tr').length,
  }
})
log('panel state:', JSON.stringify(state))

// 生单下拉 → 合单生单
const step = await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, '')
  const gen = [...document.querySelectorAll('button')].find((b) => norm(b.textContent) === '生单')
  if (!gen) return { ok: false, why: 'no 生单 button' }
  gen.click()
  return { ok: true }
})
await page.waitForTimeout(1500)

const merge = await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, '')
  const all = [...document.querySelectorAll('.el-dropdown-menu__item')]
  const names = all.map((e) => norm(e.textContent))
  const hit = all.find((e) => norm(e.textContent) === '合单生单')
  if (!hit) return { ok: false, names }
  hit.click()
  return { ok: true, names }
})
log('merge click:', JSON.stringify(merge))
await page.waitForTimeout(4000)

const dump = await page.evaluate(() => {
  const dialogs = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null)
  const t = dialogs.find((d) => (d.textContent || '').includes('金蝶未入库')) || dialogs[dialogs.length - 1]
  if (!t) return { dialog: false, visibleDialogs: dialogs.length }
  const heads = [...t.querySelectorAll('thead th')].map((th) => (th.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean)
  const retIdx = heads.findIndex((h) => h.includes('已退回'))
  const rows = [...t.querySelectorAll('tbody tr')].slice(0, 10).map((tr) => {
    const tds = [...tr.querySelectorAll('td')]
    return { cells: tds.map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 12) }
  })
  return { dialog: true, heads, retIdx, hasReturned: retIdx >= 0, rows }
})
console.log(JSON.stringify(dump, null, 2))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-returned-col-20261208/round-03.png' })
await task.finish({ keep: [] })
