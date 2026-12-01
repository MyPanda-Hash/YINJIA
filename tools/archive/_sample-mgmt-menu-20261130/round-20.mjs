/* round-20:菜单验证——硬刷新后展开「样品检验」,确认二级出现「样品管理」并挂 送样登记表/汇总表 */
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

const before = await page.evaluate(() => (document.querySelector('.leftnav')?.innerText || '').replace(/\s+/g, ' '))
log('nav before click:', before.slice(0, 200))

// 点左侧「样品检验」展开
const clicked = await page.evaluate(() => {
  const nav = document.querySelector('.leftnav')
  if (!nav) return false
  const cands = [...nav.querySelectorAll('*')].filter((e) => (e.textContent || '').trim() === '样品检验')
  const el = cands[0]
  if (!el) return false
  el.click()
  return true
})
log('clicked 样品检验:', clicked)
await page.waitForTimeout(1500)

const info = await page.evaluate(() => {
  const nav = document.querySelector('.leftnav')
  const txt = (nav?.innerText || '')
  return {
    navText: txt.replace(/\s+/g, ' '),
    hasMgmt: txt.includes('样品管理'),
    hasReg: txt.includes('送样登记表') || txt.includes('内部检测目录'),
    hasSummary: txt.includes('样品检验汇总表'),
    hasCommission: txt.includes('检验委托单'),
  }
})
log(JSON.stringify(info, null, 2))
await page.screenshot({ path: OUT + 'round-20-nav.png' })

// 点「样品管理」分组再展开,量缩进层级(看子项是否在它下面)
const nested = await page.evaluate(() => {
  const nav = document.querySelector('.leftnav')
  const items = [...nav.querySelectorAll('.nav-item, .nav-leaf, .nav-module, .mn-item, li, div')]
  const hit = items.find((e) => (e.textContent || '').trim() === '样品管理')
  if (hit) hit.click()
  return !!hit
})
await page.waitForTimeout(1200)
const after = await page.evaluate(() => (document.querySelector('.leftnav')?.innerText || '').replace(/\s+/g, ' '))
log('nested click:', nested, '| nav after:', after.slice(0, 300))
await page.screenshot({ path: OUT + 'round-20b-nav-expanded.png' })
