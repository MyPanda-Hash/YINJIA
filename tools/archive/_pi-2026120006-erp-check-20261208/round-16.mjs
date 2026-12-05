// 生产服务器截图 v7:用真实鼠标点击(CDP)选中目标行,再点「生单」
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

// 真实点击该行的单据编号单元格
const sel = `tbody tr:nth-of-type(${idx + 1}) td:nth-of-type(2)`
log('点击选择器:', sel)
try {
  await page.click(sel, { timeout: 8000 })
  log('page.click 成功')
} catch (e) {
  log('page.click 失败:', e.message)
  const box = await page.evaluate((s) => {
    const el = document.querySelector(s)
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }, sel)
  log('坐标:', JSON.stringify(box))
  if (box) {
    await page.cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 })
    await page.cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 })
    log('CDP 点击已发送')
  }
}
await page.waitForTimeout(3000)

const cur = await page.evaluate(() => {
  const r = document.querySelector('tbody tr.current-row')
  const any = document.querySelector('tbody tr.is-current, tbody tr.highlight')
  const t = r || any
  return t ? (t.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 70) : '(无 current-row)'
})
log('当前行 =', cur)

// 点工具栏「生单」
const fired = await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, '')
  const span = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && norm(e.textContent) === '生单')
  if (!span) return false
  ;(span.closest('.el-dropdown') || span.parentElement).click()
  return true
})
log('点生单 =', fired)
await page.waitForTimeout(5000)

const dump = await page.evaluate(() => {
  const dialogs = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null)
  if (!dialogs.length) return { dialog: false, n: 0 }
  const t = dialogs[dialogs.length - 1]
  const heads = [...t.querySelectorAll('thead th')].map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean)
  const rows = [...t.querySelectorAll('tbody tr')].slice(0, 8).map((tr) => [...tr.querySelectorAll('td')]
    .map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim()))
  return { dialog: true, n: dialogs.length, title: (t.querySelector('.el-dialog__title')?.textContent || '').trim(), heads, rows }
})
console.log(JSON.stringify(dump, null, 2))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(600)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/pi-2026120006-server-shot-20261208/round-16.png' })
await task.finish({ keep: [] })
