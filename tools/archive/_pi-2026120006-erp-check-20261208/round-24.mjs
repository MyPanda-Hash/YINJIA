// 生产服务器截图 v13:登录 → 右上角切「YINJIA-MES」正式库 → 打开目标单的分批送料弹窗截图
// 用户口径:看效果,不要实际操作(本脚本不点确定生单)
const task = await taskSpace('pi-shot-r24')
const page = task.page('p1')
const log = (...a) => console.log('[ego]', ...a)
const PO = 'YJ-20261123-05'
const SHOT = 'C:/Users/Lenovo/ego/pi-2026120006-server-shot-20261208/round-24.png'

await page.goto('about:blank', { timeout: 20000 })
await page.waitForTimeout(600)
await page.goto('http://36.140.66.163:8090/', { timeout: 40000 })
await page.waitForTimeout(2500)
await page.evaluate(() => { try { localStorage.clear(); sessionStorage.clear() } catch (e) {} })
await page.goto('http://36.140.66.163:8090/', { timeout: 40000 })
await page.waitForTimeout(6000)

const filled = await page.evaluate(() => {
  const setV = (el, v) => {
    if (!el) return false
    const d = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')
    d.set.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
    return true
  }
  const ins = [...document.querySelectorAll('input')].filter((i) => i.offsetParent !== null)
  const a = setV(ins.find((i) => (i.placeholder || '').includes('admin') || (i.placeholder || '').length === 0 && i.type !== 'password'), 'admin')
  const b = setV(ins.find((i) => i.type === 'password'), '123456')
  const btn = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').includes('进入系统'))
  if (btn) btn.click()
  return { account: a, password: b, button: !!btn }
})
log('login form:', JSON.stringify(filled))
await page.waitForTimeout(9000)

// 右上角当前工厂
const factoryNow = await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim()
  const el = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && /YINJIA-MES/.test(norm(e.textContent)))
  return el ? norm(el.textContent) : ''
})
log('factory now:', factoryNow)

if (factoryNow && factoryNow.includes('测试')) {
  await page.evaluate(() => {
    const norm = (s) => (s || '').replace(/\s+/g, ' ').trim()
    const el = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && /YINJIA-MES/.test(norm(e.textContent)))
    if (el) (el.closest('.el-dropdown') || el.parentElement).click()
  })
  await page.waitForTimeout(1500)
  const items = await page.evaluate(() => [...document.querySelectorAll('.el-dropdown-menu__item, .el-popper li, .el-popper a')]
    .filter((e) => e.offsetParent !== null)
    .map((e) => (e.textContent || '').replace(/\s+/g, ' ').trim()))
  log('menu:', JSON.stringify(items).slice(0, 300))
  const ok = await page.evaluate(() => {
    const list = [...document.querySelectorAll('.el-dropdown-menu__item, .el-popper li, .el-popper a')]
      .filter((e) => e.offsetParent !== null)
    const hit = list.find((e) => (e.textContent || '').replace(/\s+/g, ' ').trim() === 'YINJIA-MES')
    if (!hit) return false
    hit.click()
    return true
  })
  log('switch ok:', ok)
  await page.waitForTimeout(10000)
  const now2 = await page.evaluate(() => {
    const norm = (s) => (s || '').replace(/\s+/g, ' ').trim()
    const el = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && /YINJIA-MES/.test(norm(e.textContent)))
    return el ? norm(el.textContent) : ''
  })
  log('factory after:', now2)
}

await page.goto('http://36.140.66.163:8090/#/panelx/list/PU_ORDER', { timeout: 40000 })
await page.waitForTimeout(9000)

let idx = -1
for (let p = 1; p <= 8; p++) {
  idx = await page.evaluate(() => [...document.querySelectorAll('tbody tr')]
    .findIndex((tr) => (tr.textContent || '').includes('YJ-20261123-05')))
  if (idx >= 0) { log('page', p, 'row', idx); break }
  const next = await page.evaluate(() => {
    const b = [...document.querySelectorAll('.btn-next')].find((x) => !x.disabled)
    if (!b) return false
    b.click()
    return true
  })
  if (!next) break
  await page.waitForTimeout(3500)
}
if (idx < 0) {
  log('row not found')
  await page.screenshot({ path: 'C:/Users/Lenovo/ego/pi-2026120006-server-shot-20261208/round-24-nolist.png' })
  await task.finish({ keep: [] })
  process.exit(0)
}

// 勾选目标行(取消其它)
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

const sel = await page.evaluate(() => [...document.querySelectorAll('tbody tr')]
  .filter((tr) => {
    const i = tr.querySelector('.el-checkbox__original, input[type=checkbox]')
    return i && i.checked
  }).map((tr) => (tr.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40)))
log('checked rows:', JSON.stringify(sel))

// 用真实点击点中该行,再点生单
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
await page.waitForTimeout(11000)

const dump = await page.evaluate(() => {
  const t = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null).pop()
  if (!t) return { dialog: false }
  const heads = [...t.querySelectorAll('thead th')].map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean)
  const rows = [...t.querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('td')]
    .map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim()))
  return { dialog: true, title: (t.querySelector('.el-dialog__title')?.textContent || '').trim(), heads, rows }
})
console.log(JSON.stringify(dump, null, 2))
log('title matches target =', String(dump?.title || '').includes(PO))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(700)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: SHOT })
await task.finish({ keep: [] })
