/* round-31:收尾——把页面留在 送样登记表 并展开 样品检验/样品管理,截最终图 */
const fs = await import('node:fs/promises')
const OUT = 'C:/Users/vigna/ego/sample-mgmt-menu-20261130/'
await fs.mkdir(OUT, { recursive: true })
const spaces = await listTaskSpaces()
const entry = spaces.find((s) => s.name === 'sample-mgmt-menu-20261130')
const task = entry ? (entry.ownership === 'user' ? await claimTaskSpace(entry.id) : await taskSpace(entry.id)) : await taskSpace('sample-mgmt-menu-20261130')
const page = (await task.pages())[0] ?? (await task.adopt((await task.tabs())[0].page))

await page.goto('http://127.0.0.1:8090/#/panelx/list/SAMPLE_REG', { timeout: 60000 })
await page.waitForTimeout(6000)
const click = (sel, text) => page.evaluate(([s, t]) => {
  const el = [...document.querySelectorAll(s)].find((e) => (e.textContent || '').trim() === t)
  if (el) el.click()
  return !!el
}, [sel, text])
// 展开样品检验(若已展开会收起 → 再点一次)
await click('.leftnav .nav-group', '样品检验')
await page.waitForTimeout(600)
let txt = await page.evaluate(() => (document.querySelector('.leftnav')?.innerText || '').replace(/\s+/g, ' '))
if (!txt.includes('样品管理')) { await click('.leftnav .nav-group', '样品检验'); await page.waitForTimeout(600) }
await click('.leftnav .nav-module', '样品管理')
await page.waitForTimeout(1200)
const final = await page.evaluate(() => (document.querySelector('.leftnav')?.innerText || '').replace(/\s+/g, ' '))
console.log('final nav:', final)
await page.screenshot({ path: OUT + 'round-31-final.png' })
