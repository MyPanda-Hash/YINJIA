// round-50.mjs — 合并后复核①:手机扫码菜单只剩「扫码混料」(半成品打印不再占菜单)
//   ②「扫码混料」列表页带「半成品称重 · 打标」入口 ③混料明细页:底栏「提交」+ 转速是可选可输
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')
try { await page.cdp('Network.clearBrowserCache', {}) } catch (e) { console.log('clear cache skip: ' + e.message) }
await page.goto('http://127.0.0.1:8090/index.html?cb=' + Date.now() + '#/panelx/list/MOBILE_MIX_SCAN', { timeout: 60000 })
await page.waitForTimeout(5000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }

const listPage = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  // 左栏「手机扫码」下的子菜单(点开一级目录后能读到所有子项)
  const navItems = [...document.querySelectorAll('.el-menu-item, .el-sub-menu__title, [class*="menu-item"]')]
    .map(txt).filter((t) => /扫码混料|半成品|其他领料|其他退料|生产领料|生产退料|工序报工|自动打印/.test(t))
  return {
    navItems: [...new Set(navItems)],
    hasSemiEntry: !!document.querySelector('.mm-semi-btn'),
    semiCard: txt([...document.querySelectorAll('.mm-card')].find((el) => (el.textContent || '').includes('半成品称重')) || {}),
  }
})
console.log('列表页/菜单: ' + JSON.stringify(listPage, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-paper-20261206/r50-list-merged.png' })

// 进明细页(未完成:GD-2026-11-0007 #5)
await page.goto('http://127.0.0.1:8090/#/panelx/list/MOBILE_MIX_SCAN/doc?wo=GD-2026-11-0007&line=5', { timeout: 60000 })
await page.waitForTimeout(4500)
const docPage = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const paramCard = [...document.querySelectorAll('.mp-card')].find((el) => (el.textContent || '').includes('工艺参数'))
  return {
    footBtn: txt(document.querySelector('.mp-foot-btn') || {}),
    paramText: txt(paramCard || {}).slice(0, 200),
    speedIsSelect: !!document.querySelector('.mp-param .el-select'),
    speedPlaceholder: (document.querySelector('.mp-param .el-select input') || {}).placeholder || '',
    // 转速的候选项(点开下拉)
  }
})
console.log('明细页: ' + JSON.stringify(docPage, null, 2))
await page.evaluate(() => {
  const s = document.querySelector('.mp-param .el-select .el-select__wrapper') || document.querySelector('.mp-param .el-select')
  if (s) s.click()
})
await page.waitForTimeout(900)
const opts = await page.evaluate(() => [...document.querySelectorAll('.el-select-dropdown__item')].map((el) => (el.textContent || '').trim()).slice(0, 10))
console.log('转速候选: ' + JSON.stringify(opts))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-paper-20261206/r50b-doc-params.png' })
