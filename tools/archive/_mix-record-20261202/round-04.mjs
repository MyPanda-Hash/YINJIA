// round-04: 登录 YJ_TEST 账套 → 打开混料记录 → 取"合并单元格 + 每个物料一行"的证据
const task = await taskSpace('mix-record-20261202')
const page = task.page('p1')

const waitFor = async (fn, timeoutMs = 20000, step = 500) => {
  const t0 = Date.now()
  while (Date.now() - t0 < timeoutMs) {
    try { const v = await page.evaluate(fn); if (v) return v } catch (e) { /* 导航中会抛,忽略 */ }
    await page.waitForTimeout(step)
  }
  return null
}

// ① 清会话 → 登录页
await page.goto('http://localhost:5173/#/login', { timeout: 40000 })
await page.evaluate(() => localStorage.removeItem('mes_token')).catch(() => {})
await page.reload({ timeout: 40000 }).catch(async () => { await page.goto('http://localhost:5173/#/login', { timeout: 40000 }) })
const ready = await waitFor(() => {
  const acc = [...document.querySelectorAll('input')].find((i) => (i.placeholder || '').includes('登录账号'))
  return !!acc
})
console.log('login form ready: ' + ready)
if (!ready) { console.log('ABORT: 登录页没出来'); await task.finish({ keep: [] }); }

// ② 填账号密码
await page.evaluate(() => {
  const setVal = (el, v) => {
    el.value = v
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const ins = [...document.querySelectorAll('input')]
  setVal(ins.find((i) => (i.placeholder || '').includes('登录账号')), 'admin')
  setVal(ins.find((i) => (i.placeholder || '').includes('登录密码')), '123456')
})

// ③ 登录工厂 = YJ_TEST(测试账套)
await page.evaluate(() => {
  const sel = document.querySelector('.login-form .el-select')
  if (sel) sel.click()
})
const picked = await waitFor(() => {
  const items = [...document.querySelectorAll('.el-select-dropdown__item')]
  if (!items.length) return ''
  const t = items.find((i) => (i.textContent || '').includes('YJ_TEST')) || items[items.length - 1]
  t.click()
  return (t.textContent || '').trim()
})
console.log('factory picked: ' + picked)

// ④ 进入系统
await page.waitForTimeout(600)
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((b) => (b.innerText || '').includes('进入系统'))
  if (btn) btn.click()
})
const loggedIn = await waitFor(() => !location.hash.includes('/login'), 25000)
console.log('logged in: ' + loggedIn)

// ⑤ 打开混料记录
await page.goto('http://localhost:5173/#/panelx/list/WO_MIXING_LIST', { timeout: 40000 })
await page.waitForTimeout(1200)
const rowsOk = await waitFor(() => document.querySelectorAll('.mr-table .el-table__body tbody tr').length > 0, 20000)
console.log('rows rendered: ' + rowsOk)
await page.waitForTimeout(800)

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(600)
} catch (e) { console.log('restore skip: ' + e.message) }

const info = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.mr-table .el-table__body tbody tr')]
  const grid = rows.map((tr) => [...tr.querySelectorAll('td')].map((td) => ({
    span: td.getAttribute('rowspan') || '1',
    text: (td.innerText || '').replace(/\s+/g, ' ').trim(),
  })))
  return {
    hash: location.hash,
    rowCount: rows.length,
    gridHead: grid.slice(0, 6),
    gridTail: grid.slice(-3),
    footer: ((document.querySelector('.mr-footer') || {}).innerText || '').replace(/\s+/g, ' ').trim(),
    total: ((document.querySelector('.mr-total') || {}).innerText || '').trim(),
    draftRows: [...document.querySelectorAll('.mr-table .mr-draft-row')].length,
    tags: [...document.querySelectorAll('.mr-table .el-tag')].map((t) => (t.innerText || '').trim()),
    // 合并单元格证据:每列第一个 td 的 rowspan
    firstRowSpans: grid[0] ? grid[0].map((c) => c.span) : [],
  }
})
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-record-20261202/round-04.png' })
await task.finish({ keep: [] })
