/* round-32:验证最终顺序——样品检验 › 检验委托单(第一) + 样品管理(第二,浮层含送样登记表/汇总表) */
const fs = await import('node:fs/promises')
const OUT = 'C:/Users/vigna/ego/sample-mgmt-menu-20261130/'
await fs.mkdir(OUT, { recursive: true })
const spaces = await listTaskSpaces()
const entry = spaces.find((s) => s.name === 'sample-mgmt-menu-20261130')
const task = entry ? (entry.ownership === 'user' ? await claimTaskSpace(entry.id) : await taskSpace(entry.id)) : await taskSpace('sample-mgmt-menu-20261130')
const page = (await task.pages())[0] ?? (await task.adopt((await task.tabs())[0].page))
const log = (...a) => console.log(...a)

await page.goto('http://127.0.0.1:8090/#/panelx/list/SAMPLE_REG', { timeout: 60000 })
await page.waitForTimeout(2000)
try { await page.cdp('Page.reload', { ignoreCache: true }) } catch (e) { log('reload err ' + e.message) }
await page.waitForTimeout(9000)

const click = (sel, text) => page.evaluate(([s, t]) => {
  const el = [...document.querySelectorAll(s)].find((e) => (e.textContent || '').trim() === t)
  if (el) el.click()
  return !!el
}, [sel, text])

// 展开样品检验(必要时切换一次)
let txt = await page.evaluate(() => (document.querySelector('.leftnav')?.innerText || '').replace(/\s+/g, ' '))
if (!txt.includes('样品管理')) { await click('.leftnav .nav-group', '样品检验'); await page.waitForTimeout(800) }
await page.waitForTimeout(500)

const order = await page.evaluate(() => {
  const nav = document.querySelector('.leftnav')
  const mods = [...nav.querySelectorAll('.nav-modules > *')]
  return mods.map((m) => ({ cls: m.className, txt: (m.textContent || '').trim() }))
})
log('二级顺序:', JSON.stringify(order))

await click('.leftnav .nav-module', '样品管理')
await page.waitForTimeout(1200)
const info = await page.evaluate(() => {
  const nav = document.querySelector('.leftnav')
  const nodes = [...nav.querySelectorAll('*')]
  const box = (t) => { const el = nodes.filter((e) => (e.textContent || '').trim() === t).pop(); const r = el?.getBoundingClientRect(); return r ? { x: Math.round(r.x), y: Math.round(r.y) } : null }
  return {
    navText: (nav.innerText || '').replace(/\s+/g, ' '),
    boxes: { 检验委托单: box('检验委托单'), 样品管理: box('样品管理'), 内部检测目录: box('内部检测目录'), 样品检验汇总表: box('样品检验汇总表') },
  }
})
log(JSON.stringify(info, null, 2))
await page.screenshot({ path: OUT + 'round-32-final-order.png' })
