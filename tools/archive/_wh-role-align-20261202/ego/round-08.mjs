// round-08.mjs —— 8090:刷新 → 仓库管理计数 → 返回 → 仓库审核计数(显式重置 currentRow)
const SHOT = 'C:/YINJIA-main/tools/archive/_wh-role-align-20261202'
const task = await taskSpace('wh-role-align-20261202')
const page = task.page('p1')
const out = {}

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

async function expandAll() {
  await page.evaluate(() => {
    document.querySelectorAll('.perm-box .el-collapse-item__header').forEach((h) => {
      if (!h.classList.contains('is-active')) h.click()
    })
  })
  await page.waitForTimeout(2500)
}

await page.goto('http://127.0.0.1:8090/#/sys/org', { timeout: 40000 })
await page.reload({ timeout: 40000 })
await page.waitForSelector('.org-col.roles .el-table__body tr', { timeout: 30000 })
await page.waitForTimeout(1500)
out.fresh = await page.evaluate(() => ({ permBox: document.querySelectorAll('.perm-box').length, current: document.querySelectorAll('.current-row').length }))

async function pickRole(name) {
  await page.click(`css=.org-col.roles .el-table__body tr:has-text("${name}")`, { label: '选' + name })
  await page.waitForFunction(
    (n) => (document.querySelector('.perm-head')?.textContent || '').includes(n),
    name,
    { timeout: 20000 },
  )
  await page.waitForTimeout(800)
}

async function readRole() {
  await expandAll()
  const head = await page.evaluate(() => (document.querySelector('.perm-head')?.textContent || '').replace(/\s+/g, ' ').trim())
  const data = await countMatrix()
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await page.waitForTimeout(500)
  } catch (e) {}
  try { await page.screenshot({ path: SHOT + '/matrix-' + (head.includes('仓库审核') ? 'cksh' : 'ckgl') + '-8090.png' }) } catch (e) { console.log('shot skip: ' + e.message.slice(0, 80)) }
  return { head, ...data }
}

await pickRole('仓库管理')
out.ckgl = await readRole()
// 返回:清掉 currentRow,保证下一次点另一行一定触发 current-change
await page.click('css=.perm-head .perm-back', { label: '返回' }).catch(() => {})
await page.waitForTimeout(800)
await pickRole('仓库审核')
out.cksh = await readRole()
out.auditOnlyInCksh = out.cksh.auditChecked.length - out.ckgl.auditChecked.length
console.log(JSON.stringify(out, null, 2))
