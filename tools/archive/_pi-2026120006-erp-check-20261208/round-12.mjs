// 生产服务器截图 v3:点可见的 .el-checkbox__inner 精确勾选 YJ-20261123-05
const task = await taskSpace('pi-2026120006-server-shot-20261208')
const page = task.page('p1')
const log = (...a) => console.log('[ego]', ...a)

await page.goto('http://36.140.66.163:8090/#/panelx/list/PU_ORDER', { timeout: 40000 })
await page.waitForTimeout(8000)

// 翻页找目标行(最多 6 页)
let found = false
for (let p = 1; p <= 6 && !found; p++) {
  found = await page.evaluate(() => [...document.querySelectorAll('tbody tr')]
    .some((tr) => (tr.textContent || '').includes('YJ-20261123-05')))
  if (found) { log(`目标在第 ${p} 页`); break }
  const next = await page.evaluate(() => {
    const b = [...document.querySelectorAll('.btn-next, .el-pagination button')]
      .find((x) => (x.className || '').includes('btn-next'))
    if (!b || b.disabled) return false
    b.click()
    return true
  })
  if (!next) break
  await page.waitForTimeout(3500)
}
log('找到目标行 =', found)

// 勾选:点可见的 checkbox 壳
const picked = await page.evaluate(() => {
  const trs = [...document.querySelectorAll('tbody tr')]
  const hit = trs.find((tr) => (tr.textContent || '').includes('YJ-20261123-05'))
  if (!hit) return { ok: false }
  // 先清掉其它行的勾选
  for (const tr of trs) {
    if (tr === hit) continue
    const inner = tr.querySelector('.el-checkbox__inner')
    const inp = tr.querySelector('.el-checkbox__original, input[type=checkbox]')
    if ((inp && inp.checked) || tr.classList.contains('current-row')) {
      if (inner) inner.click()
    }
  }
  const inner = hit.querySelector('.el-checkbox__inner') || hit.querySelector('.el-checkbox')
  if (inner) inner.click()
  return { ok: true, clicked: !!inner }
})
log('勾选:', JSON.stringify(picked))
await page.waitForTimeout(2500)

const selected = await page.evaluate(() => {
  const trs = [...document.querySelectorAll('tbody tr')]
  return trs.filter((tr) => {
    const inp = tr.querySelector('.el-checkbox__original, input[type=checkbox]')
    return inp && inp.checked
  }).map((tr) => (tr.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60))
})
log('已勾选行:', JSON.stringify(selected))

await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, '')
  const span = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && norm(e.textContent) === '生单')
  ;(span?.closest('.el-dropdown') || span?.parentElement)?.click()
})
await page.waitForTimeout(4500)

const dump = await page.evaluate(() => {
  const dialogs = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null)
  const t = dialogs.find((d) => (d.textContent || '').includes('已退回')) || dialogs[dialogs.length - 1]
  if (!t) return { dialog: false, n: dialogs.length }
  const heads = [...t.querySelectorAll('thead th')].map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean)
  const rows = [...t.querySelectorAll('tbody tr')].slice(0, 6).map((tr) => [...tr.querySelectorAll('td')]
    .map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim()))
  return { dialog: true, title: (t.querySelector('.el-dialog__title')?.textContent || '').trim(), heads, rows }
})
console.log(JSON.stringify(dump, null, 2))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(600)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/pi-2026120006-server-shot-20261208/round-12.png' })
await task.finish({ keep: [] })
