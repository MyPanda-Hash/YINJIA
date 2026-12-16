// round-05.mjs — 一步到位：正式库 YJ 登录 → 组织架构 → 普通用户 → 手机扫码组
// 截图证据: round-05.png
const BASE = 'http://36.140.66.163:8090'
const SHOT = 'D:/YINJIA-main/tools/archive/_selfmade-photo-perm-20261215'
const task = await taskSpace('selfmade-photo-perm-20261215')
const page = task.page('p1')
const out = {}

await page.goto(`${BASE}/#/login`, { timeout: 60000 })
await page.waitForTimeout(1500)
// 若已登录且正是正式库 YJ,直接复用;否则清会话按 YINJIA-MES(正式库)重新登录
let st = await page.evaluate(() => ({
  hasAcc: !!document.querySelector('input[placeholder*="账号"]'),
  hash: location.hash,
  factory: localStorage.getItem('mes_factory') || '',
  hasToken: !!localStorage.getItem('mes_token'),
}))
out.startState = st
if (!(st.hasAcc === false && st.hasToken && st.factory.includes('"code":"YJ"'))) {
  await page.evaluate(() => { localStorage.clear() })
  await page.goto(`${BASE}/#/login`, { timeout: 60000 })
  await page.waitForTimeout(1500)
  await page.waitForSelector('input[placeholder*="账号"]', { timeout: 20000 })
  await page.fill('input[placeholder*="账号"]', 'admin')
  await page.fill('input[placeholder*="密码"]', '123456')
  out.factoryClick = await page.evaluate(() => {
    const sels = [...document.querySelectorAll('.login-form .el-select')]
    const target = sels[sels.length - 1] || sels[0]
    if (!target) return { ok: false, count: sels.length }
    target.click()
    return { ok: true, count: sels.length, text: (target.textContent || '').trim() }
  })
  await page.waitForTimeout(800)
  out.factoryPick = await page.evaluate(() => {
    const lis = [...document.querySelectorAll('.el-select-dropdown__item')]
    const hit = lis.find((e) => (e.textContent || '').trim() === 'YINJIA-MES')
    if (!hit) return { ok: false, items: lis.map((e) => (e.textContent || '').trim()).slice(0, 20) }
    hit.click()
    return { ok: true, text: (hit.textContent || '').trim() }
  })
  await page.waitForTimeout(500)
  await page.click('button:has-text("进入系统")')
  for (let i = 0; i < 30; i++) {
    await page.waitForTimeout(500)
    const h = await page.evaluate(() => location.hash)
    if (h && h !== '#/login' && !h.startsWith('#/login')) break
  }
}
out.afterLogin = await page.evaluate(() => ({
  hash: location.hash,
  factory: localStorage.getItem('mes_factory'),
  hasToken: !!localStorage.getItem('mes_token'),
}))

await page.goto(`${BASE}/#/sys/org`, { timeout: 60000 })
await page.waitForTimeout(5000)
out.orgState = await page.evaluate(() => ({
  roleRows: document.querySelectorAll('.org-col.roles .el-table__body tr').length,
  userRows: document.querySelectorAll('.org-col.users .el-table__body tr').length,
  hash: location.hash,
}))

let picked = { ok: false }
if (out.orgState.roleRows > 0) {
  picked = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.org-col.roles .el-table__body tr')]
    const tr = rows.find((r) => (r.textContent || '').includes('普通用户'))
      || rows.find((r) => (r.textContent || '').includes('user'))
    if (!tr) return { ok: false, rows: rows.map((r) => (r.textContent || '').replace(/\s+/g, ' ').trim()) }
    ;(tr.querySelector('.el-table__cell') || tr).click()
    return { ok: true, text: (tr.textContent || '').replace(/\s+/g, ' ').trim() }
  })
}
out.pickedRole = picked

try {
  await page.waitForSelector('.perm-box', { timeout: 15000 })
  await page.waitForSelector('.perm-box .el-collapse-item__header', { timeout: 15000 })
  await page.waitForTimeout(500)

  out.expand = await page.evaluate(() => {
    const items = [...document.querySelectorAll('.perm-box .el-collapse-item')]
    const item = items.find((i) =>
      (i.querySelector('.el-collapse-item__header')?.textContent || '').includes('手机扫码'))
    if (!item) {
      return { ok: false, headers: items.map((i) => (i.querySelector('.el-collapse-item__header')?.textContent || '').replace(/\s+/g, ' ').trim()) }
    }
    const header = item.querySelector('.el-collapse-item__header')
    if (!header.classList.contains('is-active')) header.click()
    return { ok: true, active: header.classList.contains('is-active') }
  })
  await page.waitForTimeout(1200)
  await page.waitForSelector('.perm-box .perm-table', { timeout: 15000 })

  out.group = await page.evaluate(() => {
    const items = [...document.querySelectorAll('.perm-box .el-collapse-item')]
    const item = items.find((i) =>
      (i.querySelector('.el-collapse-item__header')?.textContent || '').includes('手机扫码'))
    if (!item) return { error: 'no 手机扫码 group' }
    const table = item.querySelector('.perm-table')
    if (!table) return { error: 'group not expanded / no table' }
    const ths = [...table.querySelectorAll('thead th')].map((t) => (t.textContent || '').trim())
    const rows = [...table.querySelectorAll('tbody tr')].map((tr) => {
      const tds = [...tr.querySelectorAll('td')]
      const name = (tds[0]?.textContent || '').trim()
      const cells = {}
      ths.forEach((h, i) => {
        if (i === 0 || i >= ths.length - 1) return
        const td = tds[i]
        const cb = td?.querySelector('input[type=checkbox]')
        const all = td?.querySelector('.el-checkbox')
        cells[h] = cb ? !!cb.checked : (all ? all.classList.contains('is-checked') : null)
      })
      return { name, cells }
    })
    return {
      headers: ths,
      rowCount: rows.length,
      rows,
      target: rows.find((r) => r.name.includes('自制料制程拍照')) || null,
    }
  })
} catch (e) {
  out.matrixErr = e.message
  out.afterPick = await page.evaluate(() => ({
    permBox: !!document.querySelector('.perm-box'),
    heads: [...document.querySelectorAll('.perm-box .el-collapse-item__header')].map((h) => (h.textContent || '').replace(/\s+/g, ' ').trim()),
    body: (document.body.innerText || '').slice(-800),
  }))
}

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) {
    await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  }
  await page.waitForTimeout(500)
} catch (e) {
  console.log('restore skip: ' + e.message)
}
await page.screenshot({ path: `${SHOT}/round-05.png`, fullPage: true })
console.log(JSON.stringify(out, null, 2))
