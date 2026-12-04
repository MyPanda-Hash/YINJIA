// 2026-12-05 半成品打印 / 半成品领料 / 自制料制程拍照 —— 界面验证 round-01
// 目标:① 四张手机页能打开并渲染出关键内容;② 电脑端 SEMI_PICK_LIST 面板出列;
//      ③ 用接口先造两件半成品(称重),看单据页是否显示 件数/件重合计/件列表。
// 只读为主:页面里不点「打印」(会拉起打印对话框把会话挂住),也不点提交。
const OUT = 'D:/YINJIA-main/tools/archive/_semi-print-pick-photo-20261205/ego'
const DOC = 'PL2612059001'

const task = await taskSpace('semi-print-pick-photo-20261205')
const page = task.page('p1')

// ── 1) 登录拿 token(直打 8090,避开登录页下拉工厂)
const login = await fetch('http://127.0.0.1:8090/api/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ userName: 'admin', password: '123456' }),
}).then((r) => r.json())
console.log('login.code =', login.code)
const token = login.data.token
const call = (path, opt = {}) => fetch('http://127.0.0.1:8090/api' + path, {
  method: opt.method || 'GET',
  headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
  body: opt.body ? JSON.stringify(opt.body) : undefined,
}).then((r) => r.json())

// ── 2) 接口层先验(称重两件 → 单据口径对不对)
const before = await call('/px/semi/print/doc?docNo=' + DOC)
console.log('doc.before =', JSON.stringify(before.data || before).slice(0, 400))
if ((before.data?.明细 || []).length === 0) {
  const w1 = await call('/px/semi/print/weigh', { method: 'POST', body: { 混料单号: DOC, 重量: 1.5, 来源: 'MIX' } })
  const w2 = await call('/px/semi/print/weigh', { method: 'POST', body: { 混料单号: DOC, 重量: 2.25, 来源: 'MIX' } })
  console.log('weigh1 =', JSON.stringify(w1.data || w1))
  console.log('weigh2 =', JSON.stringify(w2.data || w2))
}
const after = await call('/px/semi/print/doc?docNo=' + DOC)
const d = after.data || {}
console.log('doc.after =', JSON.stringify({
  混料单号: d.混料单号, 工单号: d.工单号, 产品编码: d.产品编码, 批次号: d.批次号,
  件数: d.件数, 件重合计: d.件重合计, 二维码内容: d.二维码内容,
  件: (d.明细 || []).map((p) => ({ 序号: p.序号, 重量: p.重量, 打印次数: p.打印次数, 码: p.二维码内容 })),
}))

// 未打印组里应该有这张单
const open = await call('/px/semi/print/open?days=90')
const openHit = (open.list || []).find((x) => x.混料单号 === DOC)
console.log('open.group.hit =', JSON.stringify(openHit || null))

// 半成品领料:扫第一件(编码取单据上的产品编码),不提交(避免造领料记录)
if (d.产品编码) {
  const scan = await call('/px/semi/pick/scan', {
    method: 'POST',
    body: { 编码: d.产品编码, 批次号: d.批次号 || '', 二维码内容: d.二维码内容 || '' },
  })
  console.log('pick.scan =', JSON.stringify(scan.data || scan).slice(0, 500))
}

// 自制料:电脑上已保存的单据清单(可能为空 —— 空态也要能正常渲染)
const selfmade = await call('/px/selfmade/docs')
console.log('selfmade.docs.count =', (selfmade.list || []).length)

// ── 3) 浏览器会话:注入 token 到 5173
await page.goto('http://localhost:5173/#/login', { timeout: 60000 })
await page.waitForTimeout(1200)
await page.evaluate((arg) => {
  localStorage.setItem('mes_token', arg.token)
  localStorage.setItem('mes_user', JSON.stringify(arg.user))
  localStorage.setItem('mes_locale', 'zh-CN')
}, { token, user: login.data.user })

async function shot(name) {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) {
      await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    }
    await page.waitForTimeout(400)
  } catch (e) { console.log('window restore skip: ' + e.message) }
  const p = await page.screenshot({ path: `${OUT}/${name}.png` })
  console.log('shot =', p)
}

async function visit(hash, name, sel) {
  await page.goto('http://localhost:5173/#' + hash, { timeout: 60000 })
  await page.waitForTimeout(3500)
  if (sel) { try { await page.waitForSelector(sel, { state: 'visible', timeout: 8000 }) } catch (e) { console.log('selector miss: ' + sel) } }
  const info = await page.evaluate(() => ({
    hash: location.hash,
    title: (document.querySelector('.ms-title, .sd-title, .sp-title, .sm-title, .el-tabs__item.is-active') || {}).textContent?.trim() || '',
    text: (document.body.innerText || '').replace(/\n{2,}/g, '\n').slice(0, 900),
  }))
  console.log('visit ' + name + ' =', JSON.stringify(info))
  await shot(name)
}

await visit('/panelx/list/MOBILE_SEMI_PRINT', '01-semi-print-list', '.ms-card')
await visit('/panelx/list/MOBILE_SEMI_PRINT/doc?docNo=' + DOC + '&from=mix', '02-semi-print-doc', '.sd-card')
await visit('/panelx/list/MOBILE_SEMI_PICK', '03-semi-pick', '.sp-card')
await visit('/panelx/list/MOBILE_SELFMADE_PHOTO', '04-selfmade-photo-list', '.sm-card')
await visit('/panelx/list/SEMI_PICK_LIST', '05-semi-pick-list-pc', '.el-table')

// 左栏菜单:手机扫码这支里应出现两张新叶子
await page.goto('http://localhost:5173/#/m', { timeout: 60000 })
await page.waitForTimeout(2500)
const mobileHome = await page.evaluate(() => ({
  text: (document.body.innerText || '').slice(0, 600),
  tiles: [...document.querySelectorAll('[class*="tile"], [class*="icon-item"], [class*="menu-item"]')]
    .map((n) => (n.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 30),
}))
console.log('mobile.home =', JSON.stringify(mobileHome))
await shot('06-mobile-home')

await task.finish({ keep: [] })
