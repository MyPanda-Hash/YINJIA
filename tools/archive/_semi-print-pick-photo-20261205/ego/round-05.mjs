// round-05:修完列表接口解包后复验(半成品打印列表 / 自制料单据列表 / 半成品领料今日记录)
const OUT = 'D:/YINJIA-main/tools/archive/_semi-print-pick-photo-20261205/ego'
const HOST = 'http://127.0.0.1:8091'
const task = await taskSpace('semi-print-pick-photo-20261205')
const page = task.page('p1')

await page.goto(HOST + '/#/login', { timeout: 60000 })
await page.waitForTimeout(1500)
const login = await fetch(HOST + '/api/auth/login', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ userName: 'admin', password: '123456' }),
}).then((r) => r.json())
await page.evaluate((arg) => {
  localStorage.setItem('mes_token', arg.token)
  localStorage.setItem('mes_user', JSON.stringify(arg.user))
  localStorage.setItem('mes_locale', 'zh-CN')
}, { token: login.data.token, user: login.data.user })

async function shot(name) {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await page.waitForTimeout(400)
  } catch (e) { console.log('window skip: ' + e.message) }
  console.log('shot =', await page.screenshot({ path: `${OUT}/${name}.png` }))
}

async function visit(hash, name, sel) {
  await page.goto(HOST + '/#' + hash, { timeout: 60000 })
  await page.waitForTimeout(3200)
  if (sel) { try { await page.waitForSelector(sel, { state: 'visible', timeout: 10000 }) } catch { console.log('miss ' + sel) } }
  const info = await page.evaluate(() => {
    const q = (s) => document.querySelector(s)
    return {
      hash: location.hash,
      docs: [...document.querySelectorAll('.ms-doc,.sm-doc')].map((n) => (n.textContent || '').replace(/\s+/g, ' ').trim()),
      today: (q('.sp-today') || {}).textContent?.trim() || '',
      groups: [...document.querySelectorAll('.ms-grp-title,.ms-grp-num')].map((n) => (n.textContent || '').trim()),
      err: (q('.ms-err,.sm-err,.sp-err') || {}).textContent?.trim() || '',
    }
  })
  console.log('visit ' + name + ' =', JSON.stringify(info))
  await shot(name)
}

await visit('/panelx/list/MOBILE_SEMI_PRINT', '31-semi-print-list-fixed', '.ms-card')
await visit('/panelx/list/MOBILE_SELFMADE_PHOTO', '32-selfmade-list-fixed', '.sm-card')
await visit('/panelx/list/MOBILE_SEMI_PICK', '33-semi-pick-fixed', '.sp-card')

await task.finish({ keep: [] })
