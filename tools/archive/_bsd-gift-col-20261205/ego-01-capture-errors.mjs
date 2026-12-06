// 抓渲染错误:打开弹窗前挂 error/console.error 收集器,打开后 dump
const task = await taskSpace('bsd-gift-errs')
const page = task.page('p1')
const PO = 'YJ-20261012-07'
const log = (...a) => console.log('[ego]', ...a)

await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 45000 })
await page.waitForTimeout(12000)

// 收集错误
await page.evaluate(() => {
  window.__errs = []
  const oe = window.onerror
  window.onerror = function (m, s, l, c, e) { window.__errs.push('onerror: ' + m + ' @' + l + ':' + c + (e && e.stack ? '\n' + String(e.stack).slice(0, 300) : '')); return oe ? oe.apply(this, arguments) : false }
  window.addEventListener('unhandledrejection', (ev) => { window.__errs.push('rejection: ' + String(ev.reason && ev.reason.stack || ev.reason).slice(0, 400)) })
  const ce = console.error
  console.error = function (...a) { window.__errs.push('console.error: ' + a.map((x) => String(x && x.stack || x)).join(' ').slice(0, 500)); return ce.apply(console, a) }
  const cw = console.warn
  console.warn = function (...a) { window.__errs.push('console.warn: ' + a.map((x) => String(x)).join(' ').slice(0, 300)); return cw.apply(console, a) }
})

// 打开查询 → 过滤 → 生单
await page.evaluate(() => document.querySelector('.toolbar-query-btn')?.click())
await page.waitForTimeout(3500)
await page.evaluate((po) => {
  const dlg = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null).pop()
  const all = [...dlg.querySelectorAll('*')]
  const li = all.findIndex((e) => e.children.length === 0 && (e.textContent || '').replace(/\s+/g, '').trim() === '单据编号')
  let input = null
  for (let i = li + 1; i < all.length; i++) if (all[i].tagName === 'INPUT') { input = all[i]; break }
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  set.call(input, po)
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
}, PO)
await page.waitForTimeout(1200)
await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null).pop()
  const norm = (s) => (s || '').replace(/\s+/g, '')
  ;[...dlg.querySelectorAll('button')].find((b) => norm(b.textContent) === '查询')?.click()
})
await page.waitForTimeout(9000)

const idx = await page.evaluate((po) => [...document.querySelectorAll('tbody tr')]
  .findIndex((tr) => [...tr.querySelectorAll('td')].some((td) => (td.textContent || '').trim() === po)), PO)
log('idx =', idx)
if (idx < 0) { log('未找到'); await task.finish({ keep: [] }); process.exit(0) }

await page.evaluate((i) => {
  const tr = document.querySelectorAll('tbody tr')[i]
  const inp = tr.querySelector('.el-checkbox__original, input[type=checkbox]')
  if (!inp || !inp.checked) tr.querySelector('.el-checkbox__inner')?.click()
}, idx)
await page.waitForTimeout(2000)
const sel = `tbody tr:nth-of-type(${idx + 1}) td:nth-of-type(2)`
try { await page.click(sel, { timeout: 7000 }) } catch (e) {
  const box = await page.evaluate((s) => {
    const el = document.querySelector(s)
    const r = el.getBoundingClientRect()
    return { x: r.left + 60, y: r.top + r.height / 2 }
  }, sel)
  await page.cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 })
  await page.cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 })
}
await page.waitForTimeout(1500)
await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, '')
  const span = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && norm(e.textContent) === '生单')
  ;(span?.closest('.el-dropdown') || span?.parentElement)?.click()
})
await page.waitForTimeout(12000)

const res = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null).pop()
  const t = dlg?.querySelector('.el-table')
  const rows = t ? [...t.querySelectorAll('tbody tr')] : []
  return {
    title: (dlg?.querySelector('.el-dialog__title')?.textContent || '').trim(),
    rowCount: rows.length,
    errs: (window.__errs || []).slice(0, 12),
    errCount: (window.__errs || []).length,
  }
})
console.log(JSON.stringify(res, null, 2))
await task.finish({ keep: [] })
