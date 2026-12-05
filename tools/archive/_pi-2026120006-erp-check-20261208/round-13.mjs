// 生产服务器截图 v4:硬刷新避免残留弹窗,精确勾选 YJ-20261123-05 → 生单
const task = await taskSpace('pi-2026120006-server-shot-20261208')
const page = task.page('p1')
const log = (...a) => console.log('[ego]', ...a)

await page.goto('about:blank', { timeout: 20000 })
await page.waitForTimeout(800)
await page.goto('http://36.140.66.163:8090/#/panelx/list/PU_ORDER', { timeout: 40000 })
await page.waitForTimeout(9000)

const visibleDialogs = await page.evaluate(() => [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null).length)
log('初始可见弹窗数 =', visibleDialogs)

let found = false
for (let p = 1; p <= 8 && !found; p++) {
  found = await page.evaluate(() => [...document.querySelectorAll('tbody tr')].some((tr) => (tr.textContent || '').includes('YJ-20261123-05')))
  if (found) { log(`目标在第 ${p} 页`); break }
  const next = await page.evaluate(() => {
    const b = [...document.querySelectorAll('.btn-next')].find((x) => !x.disabled)
    if (!b) return false
    b.click(); return true
  })
  if (!next) break
  await page.waitForTimeout(3500)
}
log('找到目标行 =', found)

const picked = await page.evaluate(() => {
  const trs = [...document.querySelectorAll('tbody tr')]
  const hit = trs.find((tr) => (tr.textContent || '').includes('YJ-20261123-05'))
  if (!hit) return { ok: false }
  for (const tr of trs) {
    if (tr === hit) continue
    const inp = tr.querySelector('.el-checkbox__original, input[type=checkbox]')
    if (inp && inp.checked) tr.querySelector('.el-checkbox__inner')?.click()
  }
  const inp = hit.querySelector('.el-checkbox__original, input[type=checkbox]')
  if (!inp || !inp.checked) hit.querySelector('.el-checkbox__inner')?.click()
  return { ok: true }
})
log('勾选:', JSON.stringify(picked))
await page.waitForTimeout(2500)

const selected = await page.evaluate(() => [...document.querySelectorAll('tbody tr')]
  .filter((tr) => {
    const inp = tr.querySelector('.el-checkbox__original, input[type=checkbox]')
    return inp && inp.checked
  })
  .map((tr) => (tr.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 50)))
log('已勾选:', JSON.stringify(selected))

await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, '')
  const span = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && norm(e.textContent) === '生单')
  const t = span?.closest('.el-dropdown') || span?.parentElement
  if (t) t.click()
})
await page.waitForTimeout(5000)

const dump = await page.evaluate(() => {
  const dialogs = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null)
  if (!dialogs.length) return { dialog: false, n: 0 }
  const t = dialogs[dialogs.length - 1]
  const heads = [...t.querySelectorAll('thead th')].map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean)
  const rows = [...t.querySelectorAll('tbody tr')].slice(0, 6).map((tr) => [...tr.querySelectorAll('td')]
    .map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim()))
  return { dialog: true, n: dialogs.length, title: (t.querySelector('.el-dialog__title')?.textContent || '').trim(), heads, rows }
})
console.log(JSON.stringify(dump, null, 2))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(600)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/pi-2026120006-server-shot-20261208/round-13.png' })
await task.finish({ keep: [] })
