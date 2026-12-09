const task = await taskSpace('op-schedule-20261208')
const page = task.page('p1')
// 登录(测试库工厂已是 YINJIA-MES·测试库)
await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const ins = [...document.querySelectorAll('input')]
  const acc = ins.find((i) => (i.placeholder || '').includes('账号'))
  const pwd = ins.find((i) => (i.placeholder || '').includes('密码'))
  if (acc) setVal(acc, 'admin')
  if (pwd) setVal(pwd, '123456')
})
await page.waitForTimeout(300)
await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').includes('进入系统'))
  if (b) b.click()
})
await page.waitForTimeout(4000)
await page.goto('http://127.0.0.1:8090/#/prod/plan/scheduleBoard', { timeout: 30000 })
await page.waitForTimeout(3000)
// 搜索工单
const searched = await page.evaluate(() => {
  const inp = [...document.querySelectorAll('input')].find((i) => (i.placeholder || '').includes('加工单号'))
  if (!inp) return false
  const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  s.call(inp, 'GD-2026-11-0026')
  inp.dispatchEvent(new Event('input', { bubbles: true }))
  inp.dispatchEvent(new Event('change', { bubbles: true }))
  return true
})
console.log('searched=' + searched)
await page.waitForTimeout(2500)
// 勾选待排产池第一行
await page.evaluate(() => {
  const cb = document.querySelector('.el-table__body .el-checkbox__original')
  if (cb) cb.click()
})
await page.waitForTimeout(800)
// 点「排产」
await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').trim() === '排产')
  if (b) b.click()
})
await page.waitForTimeout(2500)
console.log(JSON.stringify(await page.evaluate(() => ({
  dialog: !!document.querySelector('.el-dialog'),
  dialogs: [...document.querySelectorAll('.el-dialog')].map((e) => (e.innerText || '').replace(/\s+/g, ' ').slice(0, 1500)),
})), null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-op-schedule-20261208/round-03.png' })

