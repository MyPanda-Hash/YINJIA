// round-05.mjs —— 8090 打包版(无 HMR):组织架构 仓库管理 vs 仓库审核 勾选对比
const SHOT = 'C:/YINJIA-main/tools/archive/_wh-role-align-20261202'
const task = await taskSpace('wh-role-align-20261202')
const page = task.page('p1')
const out = {}

await page.goto('http://127.0.0.1:8090/#/login', { timeout: 40000 })
await page.waitForTimeout(3000)
const needLogin = await page.evaluate(() => !document.querySelector('input[placeholder*="账号"]'))
if (needLogin) {
  await page.evaluate(() => { localStorage.removeItem('mes_token'); localStorage.removeItem('mes_user'); location.hash = '#/login'; location.reload() })
  await page.waitForTimeout(4000)
}
await page.waitForSelector('input[placeholder*="账号"]', { timeout: 30000 })
await page.fill('input[placeholder*="账号"]', 'admin')
await page.fill('input[placeholder*="密码"]', '123456')
await page.click('.login-form .el-select', { label: '选择登录工厂' })
await page.waitForSelector('.el-select-dropdown__item', { timeout: 10000 })
await page.click('text="YJ"', { label: '选正式库' })
await page.waitForTimeout(300)
await page.click('button:has-text("进入系统")', { label: '登录' })
await page.waitForTimeout(4000)
out.afterLogin = await page.evaluate(() => location.hash)

await page.goto('http://127.0.0.1:8090/#/sys/org', { timeout: 40000 })
await page.waitForSelector('.org-col.roles .el-table__body tr', { timeout: 30000 })
await page.waitForTimeout(1000)
out.factory = await page.evaluate(() => localStorage.getItem('mes_factory'))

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
  await page.waitForSelector('.perm-box .perm-table', { timeout: 30000 })
  await page.waitForTimeout(1500)
  await page.evaluate(() => {
    document.querySelectorAll('.perm-box .el-collapse-item__header').forEach((h) => {
      if (!h.classList.contains('is-active')) h.click()
    })
  })
  await page.waitForTimeout(3000)
  const head = await page.evaluate(() => (document.querySelector('.perm-head')?.textContent || '').replace(/\s+/g, ' ').trim())
  const data = await countMatrix()
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await page.waitForTimeout(600)
  } catch (e) { console.log('restore skip: ' + e.message) }
  try { await page.screenshot({ path: shot }) } catch (e) { console.log('screenshot skip: ' + e.message) }
  return { head, ...data }
}

out.ckgl = await openRole('仓库管理', SHOT + '/matrix-ckgl-8090.png')
out.cksh = await openRole('仓库审核', SHOT + '/matrix-cksh-8090.png')
console.log(JSON.stringify(out, null, 2))
