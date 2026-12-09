// round-03:用本地 8090 复刻「有普通权限、但没有本面板审批权」的工具栏
// 只在浏览器 localStorage 里把当前登录态改成 isAdmin=false + approvePanels 不含 MATERIAL_OUT
// (页面仍用 admin 令牌取数,只影响前端显隐判定),读完立刻还原。
const task = await taskSpace('audit-btn-20261216')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/MATERIAL_OUT', { timeout: 40000 })
await page.waitForTimeout(5000)

const orig = await page.evaluate(() => localStorage.getItem('mes_user') || '')

await page.evaluate(() => {
  const u = JSON.parse(localStorage.getItem('mes_user') || '{}')
  u.isAdmin = false
  u.approvePanels = ['QC_INSP', 'PURCHASE_IN']   // 别的单有审批权,生产领料单没有
  localStorage.setItem('mes_user', JSON.stringify(u))
})
await page.reload()
await page.waitForTimeout(6000)

// 打开「审批 ▼」把下拉项也读出来
const noPerm = await page.evaluate(async () => {
  const groupTexts = () => [...document.querySelectorAll('.tools .tb-group')].map((g) => (g.innerText || '').replace(/\s+/g, ' ').trim())
  const groups = groupTexts()
  const carets = [...document.querySelectorAll('.tools .tb-group .tb-caret')]
  if (carets[5]) carets[5].click()   // 第 6 组 = 审批
  await new Promise((r) => setTimeout(r, 400))
  const drop = [...document.querySelectorAll('.tools .tb-menu .ctx-item')].map((el) => (el.innerText || '').trim())
  return { toolbar: (document.querySelector('.tools')?.innerText || '').replace(/\s+/g, ' ').trim(), groups, drop, hasAuditBtn: document.body.innerText.includes('审核') }
})
await page.screenshot({ path: 'C:/Users/Lenovo/ego/audit-btn-20261216/round-03-noapprove.png' })

await page.evaluate((raw) => localStorage.setItem('mes_user', raw), orig)
await page.reload()
await page.waitForTimeout(5000)
const restored = await page.evaluate(() => [...document.querySelectorAll('.tools .tb-group')].map((g) => (g.innerText || '').replace(/\s+/g, ' ').trim()))

console.log(JSON.stringify({ noPerm, restored }, null, 2))
await task.finish({ keep: [] })
