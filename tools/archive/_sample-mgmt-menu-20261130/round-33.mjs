/* round-33:验证悬停「样品检验」浮层已分离成两列(样品检验 | 样品管理) */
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

// 悬停一级模块「样品检验」→ 打开模块级浮层
const hovered = await page.evaluate(() => {
  const g = [...document.querySelectorAll('.leftnav .nav-group')].find((e) => (e.textContent || '').trim() === '样品检验')
  if (!g) return false
  g.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false }))
  return true
})
log('hover 样品检验:', hovered)
await page.waitForTimeout(1500)

const card = await page.evaluate(() => {
  const c = document.querySelector('.fly-card')
  if (!c) return { err: 'no fly-card' }
  const groups = [...c.querySelectorAll('.card-group')].map((g) => ({
    title: (g.querySelector('.card-group-title')?.textContent || '').trim(),
    items: [...g.querySelectorAll('.card-item')].map((i) => (i.textContent || '').trim()),
  }))
  return { text: (c.innerText || '').replace(/\s+/g, ' '), groups, w: Math.round(c.getBoundingClientRect().width) }
})
log(JSON.stringify(card, null, 2))
await page.screenshot({ path: OUT + 'round-33-card-separated.png' })
