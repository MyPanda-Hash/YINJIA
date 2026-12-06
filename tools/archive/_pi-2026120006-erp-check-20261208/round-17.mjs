// 生产服务器截图 v8:等「已退回」列真正有值后再截图(避免截到异步未加载的空态)
const task = await taskSpace('pi-2026120006-server-shot-20261208')
const page = task.page('p1')
const log = (...a) => console.log('[ego]', ...a)

await page.goto('about:blank', { timeout: 20000 })
await page.waitForTimeout(800)
await page.goto('http://36.140.66.163:8090/#/panelx/list/PU_ORDER', { timeout: 40000 })
await page.waitForTimeout(10000)

let idx = -1
for (let p = 1; p <= 8; p++) {
  idx = await page.evaluate(() => [...document.querySelectorAll('tbody tr')]
    .findIndex((tr) => (tr.textContent || '').includes('YJ-20261123-05')))
  if (idx >= 0) { log(`目标在第 ${p} 页,行序 ${idx}`); break }
  const next = await page.evaluate(() => {
    const b = [...document.querySelectorAll('.btn-next')].find((x) => !x.disabled)
    if (!b) return false
    b.click(); return true
  })
  if (!next) break
  await page.waitForTimeout(3500)
}
if (idx < 0) { console.log('未找到目标行'); await task.finish({ keep: [] }) }

// 真实点击该行 → 生单
const sel = `tbody tr:nth-of-type(${idx + 1}) td:nth-of-type(2)`
try { await page.click(sel, { timeout: 8000 }) } catch (e) {
  const box = await page.evaluate((s) => {
    const el = document.querySelector(s)
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }, sel)
  if (box) {
    await page.cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 })
    await page.cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 })
  }
}
await page.waitForTimeout(2500)
await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, '')
  const span = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && norm(e.textContent) === '生单')
  ;(span?.closest('.el-dropdown') || span?.parentElement)?.click()
})

// 轮询:等目标行(YJ-YCYX-056)的「已退回」变成非 0
let ready = false
for (let i = 0; i < 25; i++) {
  await page.waitForTimeout(1500)
  const st = await page.evaluate(() => {
    const t = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null).pop()
    if (!t) return { ok: false, why: '无弹窗' }
    const heads = [...t.querySelectorAll('thead th')].map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim())
    const retIdx = heads.findIndex((h) => h.includes('已退回'))
    const rows = [...t.querySelectorAll('tbody tr')]
    const hit = rows.find((tr) => (tr.textContent || '').includes('YJ-YCYX-056'))
    if (!hit || retIdx < 0) return { ok: false, why: '无目标行或列' }
    const tds = [...hit.querySelectorAll('td')]
    return { ok: true, ret: (tds[retIdx]?.textContent || '').trim(), title: (t.querySelector('.el-dialog__title')?.textContent || '').trim() }
  })
  if (i % 4 === 0) log(`第 ${i} 次:`, JSON.stringify(st))
  if (st.ok && st.ret && st.ret !== '0' && st.ret !== '-') { log('数据已就绪:', JSON.stringify(st)); ready = true; break }
}
log('ready =', ready)
await page.waitForTimeout(1500)

const dump = await page.evaluate(() => {
  const t = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null).pop()
  if (!t) return { dialog: false }
  const heads = [...t.querySelectorAll('thead th')].map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean)
  const rows = [...t.querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('td')]
    .map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim()))
  return { dialog: true, title: (t.querySelector('.el-dialog__title')?.textContent || '').trim(), heads, rows }
})
console.log(JSON.stringify(dump, null, 2))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(600)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/pi-2026120006-server-shot-20261208/round-17.png' })
await task.finish({ keep: [] })
