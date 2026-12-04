// round-00.mjs — 混料记录纸面(20261206)开工:探登录页 DOM(工厂下拉 / 账号密码框 / 进入按钮)
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/', { timeout: 60000 })
await page.waitForTimeout(4000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }

const info = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    hash: location.hash,
    inputs: [...document.querySelectorAll('input')].map((i) => ({
      type: i.type, ph: i.placeholder || '', cls: i.className || '', val: i.value || '',
    })),
    selects: [...document.querySelectorAll('.el-select')].map((s) => txt(s)),
    buttons: [...document.querySelectorAll('button')].map(txt).filter(Boolean),
    bodyText: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 400),
  }
})
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-paper-20261206/r00-login.png' })
