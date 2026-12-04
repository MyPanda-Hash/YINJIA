// round-14: 查窗口状态(是否最小化/隐藏导致 compositor 不出帧),再按显式 bounds 恢复
const fs = await import('node:fs')
const OUT = 'C:/Users/Lenovo/ego/mix-record-20261202'
const task = await taskSpace('mix-record-20261202')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/WO_MIXING_LIST', { timeout: 60000 })
await page.waitForTimeout(3000)

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  console.log('window: ' + JSON.stringify(w))
  console.log('viewport: ' + JSON.stringify(await page.evaluate(() => ({ w: innerWidth, h: innerHeight, v: document.visibilityState }))))
  if (w && w.windowId) {
    // 显式给位置与尺寸(只给 windowState 有时不会真的把最小化窗口还原)
    await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { left: 40, top: 40, width: 1600, height: 1000, windowState: 'normal' } })
    await page.waitForTimeout(1200)
    const w2 = await page.cdp('Browser.getWindowForTarget', {})
    console.log('window after: ' + JSON.stringify(w2))
    console.log('viewport after: ' + JSON.stringify(await page.evaluate(() => ({ w: innerWidth, h: innerHeight, v: document.visibilityState }))))
  }
} catch (e) { console.log('window ops failed: ' + e.message.split('\n')[0]) }

try {
  const s = await page.cdp('Page.captureScreenshot', { format: 'png', fromSurface: true })
  fs.writeFileSync(OUT + '/shot-d.png', Buffer.from(s.data, 'base64'))
  console.log('shot-d OK ' + fs.statSync(OUT + '/shot-d.png').size)
} catch (e) { console.log('shot-d FAIL: ' + e.message.split('\n')[0]) }
await task.finish({ keep: [] })
