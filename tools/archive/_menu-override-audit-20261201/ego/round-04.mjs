// 第四轮:左栏是 .nav-group → .nav-module → .fly-card 浮层。
// 取证 ① 品质管理 > 来料品质 里有「不合格品处理单(来料)」 ② 智能供应链 > 采购管理 里没有「特采单」
const task = await taskSpace('qc-menu-fix-20261201')
const page = task.page('p1')
await page.goto('http://36.140.66.163:8090/#/dashboard', { timeout: 60000 })
await page.waitForTimeout(4500)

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

console.log('展开 品质管理 = ' + (await clickSel('.nav-group', '品质管理')))
console.log('二级: ' + JSON.stringify(await texts('.nav-module'), null, 0))
console.log('点 来料品质 = ' + (await clickSel('.nav-module', '来料品质')))
const qcCard = await texts('.fly-card .card-item')
console.log('来料品质浮层: ' + JSON.stringify(qcCard, null, 2))

await page.screenshot({ path: 'C:/Users/Lenovo/ego/qc-menu-fix-20261201/round-04-qc-card.png' })

console.log('展开 智能供应链 = ' + (await clickSel('.nav-group', '智能供应链')))
console.log('二级: ' + JSON.stringify(await texts('.nav-module'), null, 0))
console.log('点 采购管理 = ' + (await clickSel('.nav-module', '采购管理')))
const puCard = await texts('.fly-card .card-item')
console.log('采购管理浮层: ' + JSON.stringify(puCard, null, 2))
const hasTc = puCard.some((t) => t.includes('特采'))
console.log('采购管理里还有「特采」= ' + hasTc)

await page.screenshot({ path: 'C:/Users/Lenovo/ego/qc-menu-fix-20261201/round-05-purchase-card.png' })
