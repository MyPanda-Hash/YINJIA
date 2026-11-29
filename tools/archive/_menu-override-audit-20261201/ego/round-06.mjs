// 第五轮:① 打开 QC_TC_IN 面板看标题;② WMS管理 > 库存核算 浮层里应是「生产领料单」(不再是「材料出库单」)
const task = await taskSpace('qc-menu-fix-20261201')
const page = task.page('p1')

await page.goto('http://36.140.66.163:8090/#/panelx/list/QC_TC_IN', { timeout: 60000 })
await page.waitForTimeout(6000)
const title = await page.evaluate(() => ({
  hash: location.hash,
  h1: [...document.querySelectorAll('h1,h2,.panel-title,.px-title,.title')].map((e) => (e.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 6),
  bodyHead: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 300),
}))
console.log(JSON.stringify(title, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/qc-menu-fix-20261201/round-06-qctcin-panel.png' })

await page.goto('http://36.140.66.163:8090/#/dashboard', { timeout: 60000 })
await page.waitForTimeout(4000)
const clickSel = async (sel, text) => {
  const ok = await page.evaluate(({ s, t }) => {
    const els = [...document.querySelectorAll(s)]
    const el = els.find((e) => (e.textContent || '').replace(/\s+/g, ' ').trim().startsWith(t))
    if (!el) return false
    el.click()
    return true
  }, { s: sel, t: text })
  await page.waitForTimeout(1200)
  return ok
}
const texts = async (sel) =>
  page.evaluate((s) => [...document.querySelectorAll(s)].map((e) => (e.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean), sel)

console.log('展开 WMS管理 = ' + (await clickSel('.nav-group', 'WMS管理')))
console.log('点 库存核算 = ' + (await clickSel('.nav-module', '库存核算')))
const invCard = await texts('.fly-card .card-item')
console.log('库存核算浮层: ' + JSON.stringify(invCard, null, 2))
console.log('含「材料出库单」= ' + invCard.some((t) => t.includes('材料出库单')) + ' / 含「生产领料单」= ' + invCard.some((t) => t.includes('生产领料单')))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/qc-menu-fix-20261201/round-07-inv-card.png' })
