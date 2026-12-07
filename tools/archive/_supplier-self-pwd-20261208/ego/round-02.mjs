const task = await taskSpace('supplier-password-ui-20261208')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/login', { timeout: 30000 })
await page.waitForTimeout(3500)

// 账号 / 密码
await page.fill('input[placeholder="请输入登录账号"]', 'supui0101')
await page.fill('input[placeholder="请输入登录密码"]', 'Sup@123456')

// 登录工厂:选「测试库」(表单里第二个 el-select)
await page.evaluate(() => {
  const sel = [...document.querySelectorAll('.el-select')].find((s) => (s.textContent || '').includes('YINJIA-MES'))
  const wrapper = sel && sel.querySelector('.el-select__wrapper')
  ;(wrapper || sel)?.click()
})
await page.waitForTimeout(600)
const opts = await page.evaluate(() => [...document.querySelectorAll('.el-select-dropdown__item')]
  .map((i) => (i.textContent || '').replace(/\s+/g, ' ').trim()))
console.log('factory options: ' + JSON.stringify(opts))
await page.click('text=测试库')
await page.waitForTimeout(500)

await page.click('text=进入系统')
await page.waitForTimeout(6000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }

const shot = await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-supplier-pwd-20261208/r02-supplier-home.png' })
console.log(JSON.stringify(await page.evaluate(() => ({
  url: location.href,
  bar: (document.querySelector('.portal-supplier-bar')?.textContent || '').replace(/\s+/g, ' ').trim(),
  hasBar: !!document.querySelector('.portal-supplier-bar'),
  bodyHead: (document.body.innerText || '').slice(0, 400),
})), null, 1))
console.log('shot=' + shot)
