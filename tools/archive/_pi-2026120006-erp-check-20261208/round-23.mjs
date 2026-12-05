// 鐢熶骇鏈嶅姟鍣ㄦ埅鍥?v12:鐧诲綍鍚庝粠鍙充笂瑙掕彍鍗曞垏鍒般€孻INJIA-MES(姝ｅ紡搴?銆?鍐嶆埅鍥?const task = await taskSpace('pi-2026120006-shot-r23')
const page = task.page('p1')
const log = (...a) => console.log('[ego]', ...a)
const PO = 'YJ-20261123-05'

await page.goto('about:blank', { timeout: 20000 })
await page.waitForTimeout(600)
await page.goto('http://36.140.66.163:8090/', { timeout: 40000 })
await page.waitForTimeout(3000)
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
  const a = setV(ins.find((i) => (i.placeholder || '').includes('璐﹀彿')), 'admin')
  const p = setV(ins.find((i) => (i.placeholder || '').includes('瀵嗙爜')), '123456')
  ;[...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('杩涘叆绯荤粺'))?.click()
  return { account: a, password: p }
})
log('鐧诲綍:', JSON.stringify(filled))
await page.waitForTimeout(9000)

// 鍙充笂瑙掑伐鍘?鐢ㄦ埛鑿滃崟:鎵惧惈 YINJIA-MES 鐨勫彲鐐瑰厓绱?const which = await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim()
  const cands = [...document.querySelectorAll('*')].filter((e) => e.children.length === 0 && /YINJIA-MES/.test(norm(e.textContent)))
  return cands.map((e) => norm(e.textContent)).slice(0, 6)
})
log('椤靛ご宸ュ巶鏂囨湰:', JSON.stringify(which))

// 鐐瑰畠鎵撳紑鑿滃崟
await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim()
  const el = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && /YINJIA-MES/.test(norm(e.textContent)))
  if (!el) return
  const target = el.closest('[class*="user"], [class*="avatar"], [class*="header"] *, .el-dropdown') || el.parentElement
  target.click()
})
await page.waitForTimeout(1500)

const menu = await page.evaluate(() => [...document.querySelectorAll('.el-dropdown-menu__item, .el-popper li, .el-popper a')]
  .filter((e) => e.offsetParent !== null)
  .map((e) => (e.textContent || '').replace(/\s+/g, ' ').trim()))
log('鑿滃崟椤?', JSON.stringify(menu).slice(0, 400))

const switched = await page.evaluate(() => {
  const items = [...document.querySelectorAll('.el-dropdown-menu__item, .el-popper li, .el-popper a')]
    .filter((e) => e.offsetParent !== null)
  const hit = items.find((e) => {
    const t = (e.textContent || '').replace(/\s+/g, ' ').trim()
    return t === 'YINJIA-MES'
  })
  if (!hit) return { ok: false }
  hit.click()
  return { ok: true }
})
log('鍒囨寮忓簱:', JSON.stringify(switched))
await page.waitForTimeout(9000)

const after = await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim()
  const el = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && /YINJIA-MES/.test(norm(e.textContent)))
  return { factoryText: el ? norm(el.textContent) : '(鏈壘鍒?', hash: location.hash,
    loginPage: !!document.querySelector('input[placeholder*="璐﹀彿"]') }
})
log('鍒囨崲鍚?', JSON.stringify(after))

await page.goto('http://36.140.66.163:8090/#/panelx/list/PU_ORDER', { timeout: 40000 })
await page.waitForTimeout(9000)

let idx = -1
for (let p = 1; p <= 8; p++) {
  idx = await page.evaluate(() => [...document.querySelectorAll('tbody tr')]
    .findIndex((tr) => (tr.textContent || '').includes('YJ-20261123-05')))
  if (idx >= 0) { log(`绗?${p} 椤?琛屽簭 ${idx}`); break }
  const next = await page.evaluate(() => {
    const b = [...document.querySelectorAll('.btn-next')].find((x) => !x.disabled)
    if (!b) return false
    b.click(); return true
  })
  if (!next) break
  await page.waitForTimeout(3500)
}
if (idx < 0) {
  console.log('鏈壘鍒扮洰鏍囪,鍋滄')
  await page.screenshot({ path: 'C:/Users/Lenovo/ego/pi-2026120006-server-shot-20261208/round-23-nolist.png' })
  await task.finish({ keep: [] })
  process.exit(0)
}

const chk = await page.evaluate((i) => {
  const tr = document.querySelectorAll('tbody tr')[i]
  if (!tr) return { ok: false }
  for (const other of document.querySelectorAll('tbody tr')) {
    const ip = other.querySelector('.el-checkbox__original, input[type=checkbox]')
    if (other !== tr && ip && ip.checked) other.querySelector('.el-checkbox__inner')?.click()
  }
  const inp = tr.querySelector('.el-checkbox__original, input[type=checkbox]')
  if (!inp || !inp.checked) tr.querySelector('.el-checkbox__inner')?.click()
  return { ok: true }
}, idx)
log('鍕鹃€?', JSON.stringify(chk))
await page.waitForTimeout(2500)

await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, '')
  const span = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && norm(e.textContent) === '鐢熷崟')
  ;(span?.closest('.el-dropdown') || span?.parentElement)?.click()
})
await page.waitForTimeout(10000)

const dump = await page.evaluate(() => {
  const t = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null).pop()
  if (!t) return { dialog: false }
  const heads = [...t.querySelectorAll('thead th')].map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean)
  const rows = [...t.querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('td')]
    .map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim()))
  return { dialog: true, title: (t.querySelector('.el-dialog__title')?.textContent || '').trim(), heads, rows }
})
console.log(JSON.stringify(dump, null, 2))
log('鏍囬鍛戒腑鐩爣 =', String(dump?.title || '').includes(PO))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(700)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/pi-2026120006-server-shot-20261208/round-23.png' })
await task.finish({ keep: [] })

