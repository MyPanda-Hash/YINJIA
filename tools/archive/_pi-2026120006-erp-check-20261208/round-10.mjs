// 生产服务器截图:采购订单 YJ-20261123-05 的「生单(分批送料)」弹窗
// 目的:看 PI-2026-12-0006 那笔退货回冲后的效果 —— 已退回 1064 / 剩余 1050
// ⚠ 只截图,**不点提交/不点确定**(用户口径「看看它能不能正常生单,但不要实际操作」)
const task = await taskSpace('pi-2026120006-server-shot-20261208')
const page = task.page('p1')
const log = (...a) => console.log('[ego]', ...a)

await page.goto('http://36.140.66.163:8090/', { timeout: 40000 })
await page.waitForTimeout(5000)

// 登录
if (await page.evaluate(() => !!document.querySelector('input[placeholder*="账号"]'))) {
  log('登录中')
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

await page.goto('http://36.140.66.163:8090/#/panelx/list/PU_ORDER', { timeout: 40000 })
await page.waitForTimeout(7000)

// 关键字搜索这张订单
const searched = await page.evaluate(() => {
  const ins = [...document.querySelectorAll('input')].filter((i) => i.offsetParent !== null)
  const box = ins.find((i) => /搜索|关键字|单号|单据/.test(i.placeholder || ''))
  if (!box) return { ok: false, placeholders: ins.map((i) => i.placeholder).filter(Boolean).slice(0, 10) }
  const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  s.call(box, 'YJ-20261123-05')
  box.dispatchEvent(new Event('input', { bubbles: true }))
  box.dispatchEvent(new Event('change', { bubbles: true }))
  box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, bubbles: true }))
  box.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', keyCode: 13, bubbles: true }))
  return { ok: true }
})
log('搜索:', JSON.stringify(searched))
await page.waitForTimeout(6000)

const rows = await page.evaluate(() => [...document.querySelectorAll('tbody tr')].slice(0, 5)
  .map((tr) => (tr.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 110)))
log('列表行:', JSON.stringify(rows))

// 勾选命中这张订单的那一行
const picked = await page.evaluate(() => {
  const trs = [...document.querySelectorAll('tbody tr')]
  const hit = trs.find((tr) => (tr.textContent || '').includes('YJ-20261123-05'))
  if (!hit) return { ok: false }
  const box = hit.querySelector('.el-checkbox__original, input[type=checkbox]')
  if (box && !box.checked) box.click()
  return { ok: true }
})
log('勾选:', JSON.stringify(picked))
await page.waitForTimeout(2500)

// 点「生单」→ 分批送料弹窗
const opened = await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, '')
  const span = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && norm(e.textContent) === '生单')
  if (!span) return false
  ;(span.closest('.el-dropdown') || span.parentElement).click()
  return true
})
log('点生单 =', opened)
await page.waitForTimeout(4000)

const dump = await page.evaluate(() => {
  const dialogs = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null)
  const t = dialogs.find((d) => (d.textContent || '').includes('已退回')) || dialogs[dialogs.length - 1]
  if (!t) return { dialog: false, n: dialogs.length }
  const heads = [...t.querySelectorAll('thead th')].map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean)
  const retIdx = heads.findIndex((h) => h.includes('已退回'))
  const rows = [...t.querySelectorAll('tbody tr')].slice(0, 6).map((tr) => {
    const tds = [...tr.querySelectorAll('td')]
    return tds.map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim())
  })
  return { dialog: true, title: (t.querySelector('.el-dialog__title')?.textContent || '').trim(), heads, retIdx, rows }
})
console.log(JSON.stringify(dump, null, 2))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(600)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/pi-2026120006-server-shot-20261208/round-10.png' })
await task.finish({ keep: [] })
