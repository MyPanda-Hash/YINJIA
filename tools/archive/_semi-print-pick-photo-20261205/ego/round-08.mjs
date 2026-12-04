// round-08:标签码带重量 → 称重出的码 / 领料按重量挑对那一件 / 三种码都能扫
const OUT = 'D:/YINJIA-main/tools/archive/_semi-print-pick-photo-20261205/ego'
const HOST = 'http://127.0.0.1:8091'
const DOC = 'PL2612059001'
const task = await taskSpace('semi-print-pick-photo-20261205')
const page = task.page('p1')

const login = await fetch(HOST + '/api/auth/login', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ userName: 'admin', password: '123456' }),
}).then((r) => r.json())
const H = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + login.data.token }
const call = async (p, opt = {}) => (await fetch(HOST + '/api' + p, {
  method: opt.method || 'GET', headers: H, body: opt.body ? JSON.stringify(opt.body) : undefined,
})).json()

const w1 = await call('/px/semi/print/weigh', { method: 'POST', body: { 混料单号: DOC, 重量: 1.5, 来源: 'MIX' } })
const w2 = await call('/px/semi/print/weigh', { method: 'POST', body: { 混料单号: DOC, 重量: 2.25, 来源: 'MIX' } })
console.log('称重 2 件的二维码 =', JSON.stringify([w1.data?.二维码内容, w2.data?.二维码内容]))

const doc = await call('/px/semi/print/doc?docNo=' + DOC)
console.log('单据件 =', JSON.stringify((doc.data?.明细 || []).map((p) => ({ 序号: p.序号, 重量: p.重量, 码: p.二维码内容 }))))

// 同一批次两件:扫 2.25 那张必须挑到 2.25 那件(不能是最早那件)
const s225 = await call('/px/semi/pick/scan', { method: 'POST', body: { 编码: 'S031-1', 批次号: 'SX-20261205', 重量: 2.25, 二维码内容: 'S031-1|SX-20261205|2.25' } })
console.log('扫 2.25 的标签 =', JSON.stringify({ 匹配: s225.data?.匹配, 件id: s225.data?.打印记录id, 重量: s225.data?.重量, 按重量匹配: s225.data?.['按重量匹配'], 提示: s225.data?.提示 }))
const s15 = await call('/px/semi/pick/scan', { method: 'POST', body: { 编码: 'S031-1', 批次号: 'SX-20261205', 重量: 1.5, 二维码内容: 'S031-1|SX-20261205|1.5' } })
console.log('扫 1.5 的标签  =', JSON.stringify({ 匹配: s15.data?.匹配, 件id: s15.data?.打印记录id, 重量: s15.data?.重量, 按重量匹配: s15.data?.['按重量匹配'] }))
// 三种码里的另两种
const sCode = await call('/px/semi/pick/scan', { method: 'POST', body: { 编码: 'S031-1', 批次号: '', 二维码内容: 'S031-1' } })
console.log('扫「只有物料编码」 =', JSON.stringify({ 匹配: sCode.data?.匹配, 件id: sCode.data?.打印记录id, 重量: sCode.data?.重量 }))
const s2 = await call('/px/semi/pick/scan', { method: 'POST', body: { 编码: 'S031-1', 批次号: 'SX-20261205', 二维码内容: 'S031-1|SX-20261205' } })
console.log('扫「编码+批次」两段 =', JSON.stringify({ 匹配: s2.data?.匹配, 件id: s2.data?.打印记录id, 重量: s2.data?.重量 }))
// 第 2 种(编码+批次+数量)在领料端同样可用:数值对不上就退回最早未领 + 给提示
const sQty = await call('/px/semi/pick/scan', { method: 'POST', body: { 编码: 'S031-1', 批次号: 'SX-20261205', 重量: 3000, 二维码内容: 'S031-1|SX-20261205|3000' } })
console.log('扫「编码+批次+数量」 =', JSON.stringify({ 匹配: sQty.data?.匹配, 件id: sQty.data?.打印记录id, 重量: sQty.data?.重量, 提示: sQty.data?.提示 }))

const sEmpty = await call('/px/semi/pick/scan', { method: 'POST', body: { 编码: 'S031-1', 批次号: '', 重量: 2.25, 二维码内容: 'S031-1||2.25' } })
console.log('扫「编码||重量」(真实标签) =', JSON.stringify({ 匹配: sEmpty.data?.匹配, 件id: sEmpty.data?.打印记录id, 重量: sEmpty.data?.重量, 按重量匹配: sEmpty.data?.['按重量匹配'] }))

// 单据页截图(件上显示带重量的码)
await page.goto(HOST + '/#/login', { timeout: 60000 })
await page.waitForTimeout(800)
await page.evaluate((arg) => {
  localStorage.setItem('mes_token', arg.token)
  localStorage.setItem('mes_user', JSON.stringify(arg.user))
  localStorage.setItem('mes_locale', 'zh-CN')
}, { token: login.data.token, user: login.data.user })
await page.goto(HOST + '/?v=' + Date.now() + '#/panelx/list/MOBILE_SEMI_PRINT/doc?docNo=' + DOC, { timeout: 60000 })
await page.waitForTimeout(3500)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('window skip: ' + e.message) }
const info = await page.evaluate(() => ({
  lines: [...document.querySelectorAll('.sd-line')].map((n) => (n.textContent || '').replace(/\s+/g, ' ').trim()),
  kv: [...document.querySelectorAll('.sd-kv')].slice(0, 6).map((n) => (n.textContent || '').replace(/\s+/g, ' ').trim()),
}))
console.log('单据页 =', JSON.stringify(info))
console.log('shot =', await page.screenshot({ path: `${OUT}/43-semi-print-doc-qr-weight.png` }))
await task.finish({ keep: [] })
