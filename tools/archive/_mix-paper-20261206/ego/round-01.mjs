// round-01.mjs — 打开电脑端「混料记录」面板(正式库,预期空列表:证明版式能渲染)
// 并打探退出登录/工厂切换的入口(下一步要切到测试库看真实单据)
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/WO_MIXING_LIST', { timeout: 60000 })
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
    title: txt(document.querySelector('.mr-title') || {}),
    sideTitle: txt(document.querySelector('.mr-side-title') || {}),
    sideCount: txt(document.querySelector('.mr-side-count') || {}),
    sideEmpty: txt(document.querySelector('.mr-side-empty') || {}),
    docs: [...document.querySelectorAll('.mr-doc')].map((el) => txt(el)).slice(0, 5),
    paperEmpty: txt(document.querySelector('.mr-paper-empty') || {}),
    paperTitle: txt(document.querySelector('.mr-paper-title') || {}),
    headers: [...document.querySelectorAll('.mr-sheet thead th')].map(txt),
    bodyHead: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 300),
    // 退出登录入口(用户菜单):把顶栏可点的元素列出来
    headerButtons: [...document.querySelectorAll('header button, .portal-header button, .top-bar button')].map(txt).filter(Boolean).slice(0, 20),
    avatarEls: [...document.querySelectorAll('[class*="avatar"],[class*="user"]')].map((el) => (el.className || '') + ' :: ' + txt(el).slice(0, 30)).slice(0, 10),
  }
})
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-paper-20261206/r01-prod-panel.png' })
