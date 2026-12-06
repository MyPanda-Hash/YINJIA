// 生产服务器截图 v6:直接截「采购订单列表里 YJ-20261123-05 那一行」
// 该行有一格显示「送料已送X批/剩余Y/可补Z」—— 剩余从 0 变 1050 就是本次修复的直接可视证据
const task = await taskSpace('pi-2026120006-server-shot-20261208')
const page = task.page('p1')
const log = (...a) => console.log('[ego]', ...a)

await page.goto('about:blank', { timeout: 20000 })
await page.waitForTimeout(800)
await page.goto('http://36.140.66.163:8090/#/panelx/list/PU_ORDER', { timeout: 40000 })
await page.waitForTimeout(10000)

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

const info = await page.evaluate(() => {
  const tr = [...document.querySelectorAll('tbody tr')].find((x) => (x.textContent || '').includes('YJ-20261123-05'))
  if (!tr) return null
  const cells = [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').replace(/\s+/g, ' ').trim())
  tr.scrollIntoView({ block: 'center' })
  return { cells: cells.filter(Boolean) }
})
console.log(JSON.stringify(info, null, 2))
await page.waitForTimeout(1200)

// 高亮该行(只是视觉标记,不改数据)
await page.evaluate(() => {
  const tr = [...document.querySelectorAll('tbody tr')].find((x) => (x.textContent || '').includes('YJ-20261123-05'))
  if (tr) {
    tr.style.outline = '3px solid #d4380d'
    tr.style.outlineOffset = '-3px'
    tr.style.background = '#fff7e6'
  }
})
await page.waitForTimeout(600)

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(600)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/pi-2026120006-server-shot-20261208/round-15-list.png' })
await task.finish({ keep: [] })
