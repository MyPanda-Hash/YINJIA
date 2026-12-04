// round-03.mjs —— 已登录(admin/YJ_TEST)直接看组织架构:仓库管理 vs 仓库审核 勾选对比
const SHOT = 'C:/YINJIA-main/tools/archive/_wh-role-align-20261202'
const task = await taskSpace('wh-role-align-20261202')
const page = task.page('p1')

async function countMatrix() {
  return await page.evaluate(() => {
    const res = { groups: 0, rows: 0, viewChecked: 0, auditChecked: [], selfAuditChecked: [] }
    for (const table of document.querySelectorAll('.perm-table')) {
      const ths = [...table.querySelectorAll('thead th')].map((t) => (t.textContent || '').trim())
      const ai = ths.indexOf('审批')
      const si = ths.indexOf('本人自审')
      const vi = ths.indexOf('可见')
      if (ai >= 0 || si >= 0) res.groups++
      for (const tr of table.querySelectorAll('tbody tr')) {
        const tds = [...tr.querySelectorAll('td')]
        if (!tds.length) continue
        res.rows++
        const cb = (i) => {
          const td = tds[i]; const el = td && td.querySelector('input[type=checkbox]')
          return !!(el && el.checked)
        }
        const name = (tds[0].textContent || '').trim()
        if (vi >= 0 && cb(vi)) res.viewChecked++
        if (ai >= 0 && cb(ai)) res.auditChecked.push(name)
        if (si >= 0 && cb(si)) res.selfAuditChecked.push(name)
      }
    }
    return res
  })
}

async function openRole(name, shot) {
  await page.evaluate((n) => {
    const rows = [...document.querySelectorAll('.org-col.roles .el-table__body tr')]
    const tr = rows.find((r) => (r.textContent || '').includes(n))
    if (tr) { const cell = tr.querySelector('.el-table__cell') || tr; cell.click() }
  }, name)
  await page.waitForSelector('.perm-box .perm-table', { timeout: 25000 })
  await page.waitForTimeout(1200)
  await page.evaluate(() => {
    document.querySelectorAll('.perm-box .el-collapse-item__header').forEach((h) => {
      if (!h.classList.contains('is-active')) h.click()
    })
  })
  await page.waitForTimeout(2500)
  const head = await page.evaluate(() => (document.querySelector('.perm-head')?.textContent || '').replace(/\s+/g, ' ').trim())
  const data = await countMatrix()
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await page.waitForTimeout(400)
  } catch (e) { console.log('restore skip: ' + e.message) }
  await page.screenshot({ path: shot })
  return { head, ...data }
}

await page.goto('http://localhost:5173/#/sys/org', { timeout: 30000 })
await page.waitForSelector('.org-col.roles .el-table__body tr', { timeout: 25000 })
await page.waitForTimeout(1000)
const out = {}
out.factory = await page.evaluate(() => localStorage.getItem('mes_factory'))
out.ckgl = await openRole('仓库管理', SHOT + '/matrix-ckgl.png')
out.cksh = await openRole('仓库审核', SHOT + '/matrix-cksh.png')
out.auditDiff = out.cksh.auditChecked.length - out.ckgl.auditChecked.length
console.log(JSON.stringify(out, null, 2))
