// round-12: 把 ego 浏览器的登录态还原成正式账套 YJ(验证期间临时切到了 YJ_TEST)
const task = await taskSpace('mix-record-20261202')
const page = task.page('p1')
const waitFor = async (fn, timeoutMs = 25000, step = 400) => {
  const t0 = Date.now()
  while (Date.now() - t0 < timeoutMs) {
    try { const v = await page.evaluate(fn); if (v) return v } catch { /* 导航中 */ }
    await page.waitForTimeout(step)
  }
  return null
}

await page.goto('http://localhost:5173/#/login', { timeout: 40000 })
await page.evaluate(() => localStorage.removeItem('mes_token')).catch(() => {})
await page.reload({ timeout: 40000 }).catch(async () => { await page.goto('http://localhost:5173/#/login', { timeout: 40000 }) })
const ready = await waitFor(() => !!([...document.querySelectorAll('input')].find((i) => (i.placeholder || '').includes('登录账号'))))
console.log('login ready: ' + ready)
await page.evaluate(() => {
  const setVal = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })) }
  const ins = [...document.querySelectorAll('input')]
  setVal(ins.find((i) => (i.placeholder || '').includes('登录账号')), 'admin')
  setVal(ins.find((i) => (i.placeholder || '').includes('登录密码')), '123456')
})
await page.evaluate(() => { const sel = document.querySelector('.login-form .el-select'); if (sel) sel.click() })
const picked = await waitFor(() => {
  const items = [...document.querySelectorAll('.el-select-dropdown__item')]
  if (!items.length) return ''
  const t = items.find((i) => (i.textContent || '').trim() === 'YJ' || (i.textContent || '').includes('YINJIA-MES'))
  if (!t) return 'NOT-FOUND:' + items.map((i) => (i.textContent || '').trim()).join('|')
  t.click()
  return (t.textContent || '').trim()
})
console.log('factory picked: ' + picked)
await page.waitForTimeout(600)
await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => (x.innerText || '').includes('进入系统')); if (b) b.click() })
const done = await waitFor(() => !location.hash.includes('/login'))
console.log('back on prod ledger: ' + done + ' hash=' + await page.evaluate(() => location.hash))
// 顺手确认正式库这一页正常(正式库混料记录是空表 ⇒ 空状态文案,不应报错)
await page.goto('http://localhost:5173/#/panelx/list/WO_MIXING_LIST', { timeout: 40000 })
await page.waitForTimeout(3000)
console.log(JSON.stringify(await page.evaluate(() => ({
  hash: location.hash,
  rows: document.querySelectorAll('.mr-table .el-table__body tbody tr').length,
  empty: (document.querySelector('.mr-table .el-table__empty-text') || {}).innerText || '',
  total: (document.querySelector('.mr-total') || {}).innerText || '',
  err: (document.querySelector('.mr-alert') || {}).innerText || '',
})), null, 2))
await task.finish({ keep: [] })
