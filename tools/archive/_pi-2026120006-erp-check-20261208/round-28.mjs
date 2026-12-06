// v17:用面板「查询」条件过滤出目标单,再打开分批送料弹窗截图
const task = await taskSpace('pi-shot-r28')
const page = task.page('p1')
const log = (...a) => console.log('[ego]', ...a)
const PO = 'YJ-20261123-05'
const SHOT = 'C:/Users/Lenovo/ego/pi-2026120006-server-shot-20261208/round-28.png'

await page.goto('http://36.140.66.163:8090/#/panelx/list/PU_ORDER', { timeout: 45000 })
await page.waitForTimeout(16000)

// 打开「查询」条件面板
const opened = await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, '')
  const b = [...document.querySelectorAll('button, span, .el-button')]
    .find((x) => norm(x.textContent) === '查询' && x.offsetParent !== null)
  if (!b) return false
  b.click()
  return true
})
log('open query:', opened)
await page.waitForTimeout(3000)

const fields = await page.evaluate(() => {
  const dlgs = [...document.querySelectorAll('.el-dialog, .el-drawer, .el-collapse')].filter((d) => d.offsetParent !== null)
  const scope = dlgs.find((d) => /单据编号|查询条件|查询/.test(d.textContent || '')) || document.body
  return [...scope.querySelectorAll('input')].filter((i) => i.offsetParent !== null)
    .map((i) => i.placeholder || '').slice(0, 20)
})
log('query fields:', JSON.stringify(fields))

// 找到「单据编号」输入框并填目标单号
const filled = await page.evaluate((po) => {
  const dlgs = [...document.querySelectorAll('.el-dialog, .el-drawer')].filter((d) => d.offsetParent !== null)
  const scope = dlgs.find((d) => /单据编号|查询条件|查询/.test(d.textContent || '')) || document
  const labels = [...scope.querySelectorAll('label, .el-form-item__label, span')]
  let input = null
  for (const lb of labels) {
    if ((lb.textContent || '').replace(/\s+/g, '').includes('单据编号')) {
      const item = lb.closest('.el-form-item') || lb.parentElement
      input = item?.querySelector('input')
      if (input) break
    }
  }
  if (!input) {
    const ins = [...scope.querySelectorAll('input')].filter((i) => i.offsetParent !== null)
    input = ins[0]
  }
  if (!input) return { ok: false, n: 0 }
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  set.call(input, po)
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
  return { ok: true, ph: input.placeholder || '' }
}, PO)
log('fill:', JSON.stringify(filled))
await page.waitForTimeout(1200)

// 点查询/确定
const applied = await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, '')
  const cands = [...document.querySelectorAll('button, .el-button')].filter((b) => b.offsetParent !== null)
  const b = cands.find((x) => ['查询', '确定', '搜索'].includes(norm(x.textContent)))
  if (!b) return false
  b.click()
  return true
})
log('apply:', applied)
await page.waitForTimeout(9000)

const st = await page.evaluate(() => ({
  rows: document.querySelectorAll('tbody tr').length,
  texts: [...document.querySelectorAll('tbody tr')].slice(0, 5)
    .map((tr) => (tr.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 50)),
}))
log('after query:', JSON.stringify(st))

const idx = await page.evaluate(() => [...document.querySelectorAll('tbody tr')]
  .findIndex((tr) => (tr.textContent || '').includes('YJ-20261123-05')))
log('idx =', idx)
if (idx < 0) {
  await page.screenshot({ path: 'C:/Users/Lenovo/ego/pi-2026120006-server-shot-20261208/round-28-noquery.png' })
  await task.finish({ keep: [] })
  process.exit(0)
}

await page.evaluate((i) => {
  const tr = document.querySelectorAll('tbody tr')[i]
  for (const other of document.querySelectorAll('tbody tr')) {
    const ip = other.querySelector('.el-checkbox__original, input[type=checkbox]')
    if (other !== tr && ip && ip.checked) other.querySelector('.el-checkbox__inner')?.click()
  }
  const inp = tr.querySelector('.el-checkbox__original, input[type=checkbox]')
  if (!inp || !inp.checked) tr.querySelector('.el-checkbox__inner')?.click()
}, idx)
await page.waitForTimeout(2500)

const sel2 = `tbody tr:nth-of-type(${idx + 1}) td:nth-of-type(2)`
try { await page.click(sel2, { timeout: 8000 }) } catch (e) {
  const box = await page.evaluate((s) => {
    const el = document.querySelector(s)
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { x: r.left + Math.min(60, r.width / 2), y: r.top + r.height / 2 }
  }, sel2)
  if (box) {
    await page.cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 })
    await page.cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 })
  }
}
await page.waitForTimeout(2000)
await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, '')
  const span = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && norm(e.textContent) === '生单')
  ;(span?.closest('.el-dropdown') || span?.parentElement)?.click()
})
await page.waitForTimeout(13000)

const dump = await page.evaluate(() => {
  const t = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null).pop()
  if (!t) return { dialog: false }
  const heads = [...t.querySelectorAll('thead th')].map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean)
  const rows = [...t.querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('td')]
    .map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim()))
  return { dialog: true, title: (t.querySelector('.el-dialog__title')?.textContent || '').trim(), heads, rows }
})
console.log(JSON.stringify(dump, null, 2))
log('title matches =', String(dump?.title || '').includes(PO))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(700)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: SHOT })
await task.finish({ keep: [] })
