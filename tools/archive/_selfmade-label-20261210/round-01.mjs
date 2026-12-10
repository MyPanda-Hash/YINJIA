// round-01: 自制料「标识卡」视觉走查（2026-12-10）
// 目标：① 录入页二维码格变成标识卡（左边三行 + 二维码在旁）；② 标识卡出纸 HTML 真渲染一张卡。
// 不保存任何单据（只填表看效果），因此不动数据库。
const DIR = 'C:/Users/vigna/ego/selfmade-label-20261210'
const task = await taskSpace('selfmade-label-20261210')

const page = task.page('p1')
await page.goto('http://localhost:5173/#/rd/selfmadeEntry', { timeout: 60000 })
await page.waitForTimeout(4000)

// 恢复窗口（最小化时截图会失败）
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }

const state = await page.evaluate(() => {
  const txt = (sel) => [...document.querySelectorAll(sel)].map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim())
  return {
    hash: location.hash,
    hasLogin: !!document.querySelector('input[placeholder*="账号"]'),
    buttons: txt('button').slice(0, 20),
    tableHeads: txt('th'),
  }
})
console.log(JSON.stringify(state, null, 2))

if (state.hasLogin) {
  console.log('NEED_LOGIN')
}
await page.screenshot({ path: DIR + '/round-01-entry.png' })
