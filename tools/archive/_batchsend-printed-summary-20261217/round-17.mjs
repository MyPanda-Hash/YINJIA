const task = await useTaskSpace('batchsend-printed-summary-20261217')
const page = task.page('p1')
const docNo = 'YJ-20260320-02'
await page.click('loc=role:button[name="YINJIA-MES"]')
await page.click('loc=role:menuitem[name="YINJIA-MES·测试库"]')
await page.waitForSelector('input[placeholder="请输入该账套的登录密码"]', { timeout: 15000 })
await page.fill('input[placeholder="请输入该账套的登录密码"]', '123456')
await page.click('loc=role:button[name="切换并重新登录"]')
await page.waitForFunction(() => location.hash.includes('/dashboard'), undefined, { timeout: 30000 }).catch(() => {})
await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 30000 })
await page.waitForSelector('input[placeholder="模糊搜索"]', { timeout: 25000 })
await page.fill('input[placeholder="模糊搜索"]', docNo)
await page.click('loc=role:button[name="查找"]')
await page.waitForFunction((no) =>
  [...document.querySelectorAll('td')].some((td) => (td.innerText || '').trim() === no), docNo, { timeout: 10000 }).catch(() => {})
const clicked = await page.evaluate((no) => {
  const el = [...document.querySelectorAll('td')].find((td) => (td.innerText || '').trim() === no)
  if (!el) return false
  el.click()
  return true
}, docNo)
console.log({ clicked })
await page.waitForFunction((no) => (document.body.innerText || '').includes('单据：' + no), docNo, { timeout: 15000 }).catch(() => {})
console.log(JSON.stringify(await page.evaluate((no) => ({
  url: location.href,
  hasDoc: (document.body.innerText || '').includes('单据：' + no),
  top: (document.body.innerText || '').slice(0, 900),
}), docNo), null, 2))
