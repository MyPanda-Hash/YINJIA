/* round-24:en 下展开 样品管理 二级浮层,点两个子项确认路由;最后还原中文 */
const fs = await import('node:fs/promises')
const OUT = 'C:/Users/vigna/ego/sample-mgmt-menu-20261130/'
await fs.mkdir(OUT, { recursive: true })
const spaces = await listTaskSpaces()
const entry = spaces.find((s) => s.name === 'sample-mgmt-menu-20261130')
const task = entry ? (entry.ownership === 'user' ? await claimTaskSpace(entry.id) : await taskSpace(entry.id)) : await taskSpace('sample-mgmt-menu-20261130')
const page = (await task.pages())[0] ?? (await task.adopt((await task.tabs())[0].page))
const log = (...a) => console.log(...a)

const clickModule = (t) => page.evaluate((x) => {
  const el = [...document.querySelectorAll('.leftnav .nav-module')].find((e) => (e.textContent || '').trim() === x)
  if (el) el.click()
  return !!el
}, t)
const clickLeaf = (t) => page.evaluate((x) => {
  const el = [...document.querySelectorAll('.leftnav *')].filter((e) => (e.textContent || '').trim() === x).pop()
  if (el) el.click()
  return !!el
}, t)

log('open Sample Management:', await clickModule('Sample Management'))
await page.waitForTimeout(1200)
const fly = await page.evaluate(() => (document.querySelector('.leftnav')?.innerText || '').replace(/\s+/g, ' '))
log('nav(en) after open:', fly)
await page.screenshot({ path: OUT + 'round-24-en-flyout.png' })

log('click Sample Submission Register:', await clickLeaf('Sample Submission Register'))
await page.waitForTimeout(3500)
log('hash:', await page.evaluate(() => location.hash))

log('reopen:', await clickModule('Sample Management'))
await page.waitForTimeout(1000)
log('click Sample Inspection Summary:', await clickLeaf('Sample Inspection Summary'))
await page.waitForTimeout(3500)
log('hash:', await page.evaluate(() => location.hash))
await page.screenshot({ path: OUT + 'round-24b-summary.png' })

await page.evaluate(() => localStorage.setItem('mes_locale', 'zh-CN'))
try { await page.cdp('Page.reload', { ignoreCache: true }) } catch (e) {}
await page.waitForTimeout(7000)
log('restored:', await page.evaluate(() => localStorage.getItem('mes_locale')))
