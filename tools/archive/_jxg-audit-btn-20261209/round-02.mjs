// round-02:证明「没有该面板审批权 ⇒ 审核/审批通过/审批驳回三颗按钮整颗不渲染」
// 做法:只在浏览器 localStorage 里临时把 MATERIAL_OUT 从 user.approvePanels 里摘掉,刷新后读工具栏,
// 读完立刻还原原始 mes_user 并刷新(不动服务器、不动数据库)。
const task = await taskSpace('audit-btn-20261216')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/MATERIAL_OUT', { timeout: 40000 })
await page.waitForTimeout(5000)

const before = await page.evaluate(() => {
  const raw = localStorage.getItem('mes_user') || ''
  const u = JSON.parse(raw || '{}')
  return { raw, isAdmin: u.isAdmin, hasKey: Array.isArray(u.approvePanels), approveCount: (u.approvePanels || []).length, hasMatOut: (u.approvePanels || []).includes('MATERIAL_OUT') }
})

// 临时摘权
await page.evaluate(() => {
  const u = JSON.parse(localStorage.getItem('mes_user') || '{}')
  u.approvePanels = (u.approvePanels || []).filter((p) => p !== 'MATERIAL_OUT')
  localStorage.setItem('mes_user', JSON.stringify(u))
})
await page.reload()
await page.waitForTimeout(5000)

const after = await page.evaluate(() => {
  const tb = (document.querySelector('.tools')?.innerText || '').replace(/\s+/g, ' ').trim()
  const groups = [...document.querySelectorAll('.tools .tb-group')].map((g) => (g.innerText || '').replace(/\s+/g, ' ').trim())
  return { toolbar: tb, groups }
})

await page.screenshot({ path: 'C:/Users/Lenovo/ego/audit-btn-20261216/round-02-noperm.png' })

// 还原
await page.evaluate((raw) => { localStorage.setItem('mes_user', raw) }, before.raw)
await page.reload()
await page.waitForTimeout(5000)
const restored = await page.evaluate(() => (document.querySelector('.tools')?.innerText || '').replace(/\s+/g, ' ').trim())

console.log(JSON.stringify({ before: { isAdmin: before.isAdmin, approveCount: before.approveCount, hasMatOut: before.hasMatOut }, after, restored }, null, 2))
await task.finish({ keep: [] })
