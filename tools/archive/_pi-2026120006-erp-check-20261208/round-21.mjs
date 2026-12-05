// 鐢熶骇鏈嶅姟鍣ㄦ埅鍥?v10:姝ｅ紡搴?+ 鏍￠獙 current-row 鍛戒腑鐩爣鍗曞悗鎵嶇偣鐢熷崟
const task = await taskSpace('pi-2026120006-shot-r21')
const page = task.page('p1')
const log = (...a) => console.log('[ego]', ...a)
const PO = 'YJ-20261123-05'

await page.goto('about:blank', { timeout: 20000 })
await page.waitForTimeout(600)
await page.goto('http://36.140.66.163:8090/', { timeout: 40000 })
await page.waitForTimeout(2500)
await page.evaluate(() => { try { localStorage.clear(); sessionStorage.clear() } catch (e) {} })
await page.goto('http://36.140.66.163:8090/', { timeout: 40000 })
await page.waitForTimeout(5000)

await page.evaluate(() => {
  const sels = [...document.querySelectorAll('.el-select')]
  if (sels.length) (sels[0].querySelector('.el-input__inner') || sels[0]).click()
})
await page.waitForTimeout(1200)
await page.evaluate(() => {
  const items = [...document.querySelectorAll('.el-select-dropdown__item')].filter((e) => e.offsetParent !== null)
  const hit = items.find((e) => /YINJIA-MES/.test(e.textContent || '') && !/娴嬭瘯/.test(e.textContent || ''))
  hit?.click()
})
await page.waitForTimeout(800)
await page.evaluate(() => {
  const set = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const ins = [...document.querySelectorAll('input')].filter((i) => i.offsetParent !== null)
  set(ins.find((i) => (i.placeholder || '').includes('璐﹀彿')), 'admin')
  set(ins.find((i) => (i.placeholder || '').includes('瀵嗙爜')), '123456')
  ;[...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('杩涘叆绯荤粺'))?.click()
})
await page.waitForTimeout(8000)

await page.goto('http://36.140.66.163:8090/#/panelx/list/PU_ORDER', { timeout: 40000 })
await page.waitForTimeout(9000)

// 缈婚〉鎵剧洰鏍?let idx = -1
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
if (idx < 0) { console.log('鏈壘鍒扮洰鏍囪'); await task.finish({ keep: [] }) }

// 婊氬埌鍙 + 鍙栫湡瀹炲潗鏍囩偣
const box = await page.evaluate((i) => {
  const tr = document.querySelectorAll('tbody tr')[i]
  if (!tr) return null
  tr.scrollIntoView({ block: 'center' })
  const td = tr.querySelectorAll('td')[1] || tr.querySelector('td')
  const r = td.getBoundingClientRect()
  return { x: r.left + Math.min(60, r.width / 2), y: r.top + r.height / 2 }
}, idx)
await page.waitForTimeout(500)
for (const type of ['mousePressed', 'mouseReleased']) {
  await page.cdp('Input.dispatchMouseEvent', { type, x: box.x, y: box.y, button: 'left', clickCount: 1 })
}
await page.waitForTimeout(2500)

const cur = await page.evaluate(() => {
  const r = document.querySelector('tbody tr.current-row')
  return r ? (r.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60) : '(鏃?'
})
log('current-row =', cur)

// 鍕鹃€夎琛?淇濊瘉鐢熷崟浣滅敤鍦ㄥ畠韬笂)
const chk = await page.evaluate((i) => {
  const tr = document.querySelectorAll('tbody tr')[i]
  const inner = tr?.querySelector('.el-checkbox__inner')
  const inp = tr?.querySelector('.el-checkbox__original, input[type=checkbox]')
  if (!inp?.checked) inner?.click()
  return { checked: !!inp?.checked }
}, idx)
log('鍕鹃€?', JSON.stringify(chk))
await page.waitForTimeout(2000)

const selected = await page.evaluate(() => [...document.querySelectorAll('tbody tr')]
  .filter((tr) => {
    const i = tr.querySelector('.el-checkbox__original, input[type=checkbox]')
    return i && i.checked
  }).map((tr) => (tr.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40)))
log('宸插嬀閫?', JSON.stringify(selected))

await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, '')
  const span = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && norm(e.textContent) === '鐢熷崟')
  ;(span?.closest('.el-dropdown') || span?.parentElement)?.click()
})
await page.waitForTimeout(9000)

const dump = await page.evaluate(() => {
  const t = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null).pop()
  if (!t) return { dialog: false }
  const heads = [...t.querySelectorAll('thead th')].map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean)
  const rows = [...t.querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('td')]
    .map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim()))
  return { dialog: true, title: (t.querySelector('.el-dialog__title')?.textContent || '').trim(), heads, rows }
})
console.log(JSON.stringify(dump, null, 2))
log('鏍囬鏄惁涓虹洰鏍囧崟 =', String(dump?.title || '').includes(PO))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(700)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/pi-2026120006-server-shot-20261208/round-21.png' })
await task.finish({ keep: [] })

