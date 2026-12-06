// 把 ego 浏览器会话切回正式库(测试期间切到了测试库)
const task = await taskSpace('bsd-restore-prod')
const page = task.page('p1')
const log = (...a) => console.log('[ego]', ...a)

await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 45000 })
await page.waitForTimeout(8000)

const cur = await page.evaluate(() => {
  try { return JSON.parse(localStorage.getItem('mes_factory') || '{}').code || '(无)' } catch (e) { return '(解析失败)' }
})
log('当前工厂代码:', cur)

if (cur === 'YJ_TEST') {
  const ok = await page.evaluate(async () => {
    const r = await fetch('/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userName: 'admin', password: '123456', factory: 'YJ' }),
    })
    const j = await r.json()
    const tk = j?.data?.token
    if (!tk) return false
    localStorage.setItem('mes_token', tk)
    localStorage.setItem('mes_factory', JSON.stringify({ code: 'YJ', name: 'YINJIA-MES' }))
    if (j?.data?.user) localStorage.setItem('mes_user', JSON.stringify(j.data.user))
    return true
  })
  log('切回正式库:', ok)
  await page.waitForTimeout(1500)
  const now = await page.evaluate(() => {
    try { return JSON.parse(localStorage.getItem('mes_factory') || '{}').code || '(无)' } catch (e) { return '(解析失败)' }
  })
  log('切换后工厂代码:', now)
}
await task.finish({ keep: [] })
