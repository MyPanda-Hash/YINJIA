// 2026-12-05 第二轮:把半成品标签预览页渲染出来截图,和用户样张逐行对照
const OUT = 'D:/YINJIA-main/tools/archive/_semi-print-pick-photo-20261205/ego'
const HOST = 'http://127.0.0.1:8091'
const task = await taskSpace('semi-print-pick-photo-20261205')
const page = task.page('p1')

// 1) 标签版式(本地文件,不依赖登录)
await page.goto('file:///D:/YINJIA-main/_scratch/semi-label-preview/labels.html', { timeout: 60000 })
await page.waitForTimeout(800)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('window skip: ' + e.message) }
console.log('shot label =', await page.screenshot({ path: `${OUT}/41-semi-label-preview.png` }))
const txt = await page.evaluate(() => {
  const lbl = document.querySelector('.lbl')
  return lbl ? {
    rows: [...lbl.querySelectorAll('.row')].map((r) => (r.textContent || '').replace(/\s+/g, ' ').trim()),
    hasSupplier: (lbl.textContent || '').includes('供应商'),
    qr: !!lbl.querySelector('.qr img'),
  } : null
})
console.log('label =', JSON.stringify(txt))

// 2) 8091 上真造两件(同批次不同重量),验证二维码带重量 + 领料按重量挑对那一件
const login = await fetch(HOST + '/api/auth/login', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ userName: 'admin', password: '123456' }),
}).then((r) => r.json())
const H = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + login.data.token }
const call = async (p, opt = {}) => (await fetch(HOST + '/api' + p, {
  method: opt.method || 'GET', headers: H, body: opt.body ? JSON.stringify(opt.body) : undefined,
})).json()

const DOC = 'PL2612059001'
const w1 = await call('/px/semi/print/weigh', { method: 'POST', body: { 混料单号: DOC, 重量: 1.5, 来源: 'MIX' } })
const w2 = await call('/px/semi/print/weigh', { method: 'POST', body: { 混料单号: DOC, 重量: 2.25, 来源: 'MIX' } })
console.log('weigh =', JSON.stringify([w1.data?.二维码内容, w2.data?.二维码内容]))

// 扫"第 2 件"的标签:必须挑到 2.25 那件,而不是最早那件
const scan2 = await call('/px/semi/pick/scan', { method: 'POST', body: { 编码: 'S031-1', 批次号: 'SX-20261205', 重量: 2.25, 二维码内容: 'S031-1|SX-20261205|2.25' } })
console.log('scan(2.25) =', JSON.stringify({ 匹配: scan2.data?.匹配, 件id: scan2.data?.打印记录id, 重量: scan2.data?.重量, 按重量: scan2.data?.['按重量匹配'], 提示: scan2.data?.提示 }))
const scan1 = await call('/px/semi/pick/scan', { method: 'POST', body: { 编码: 'S031-1', 批次号: 'SX-20261205', 重量: 1.5, 二维码内容: 'S031-1|SX-20261205|1.5' } })
console.log('scan(1.5)  =', JSON.stringify({ 匹配: scan1.data?.匹配, 件id: scan1.data?.打印记录id, 重量: scan1.data?.重量, 按重量: scan1.data?.['按重量匹配'] }))
// 只有编码的老码(第 1 种形态)
const scanOld = await call('/px/semi/pick/scan', { method: 'POST', body: { 编码: 'S031-1', 批次号: '', 二维码内容: 'S031-1' } })
console.log('scan(只编码) =', JSON.stringify({ 匹配: scanOld.data?.匹配, 件id: scanOld.data?.打印记录id, 重量: scanOld.data?.重量 }))
// 编码+批次 两段老码
const scan2seg = await call('/px/semi/pick/scan', { method: 'POST', body: { 编码: 'S031-1', 批次号: 'SX-20261205', 二维码内容: 'S031-1|SX-20261205' } })
console.log('scan(两段) =', JSON.stringify({ 匹配: scan2seg.data?.匹配, 件id: scan2seg.data?.打印记录id, 重量: scan2seg.data?.重量 }))

// 3) 单据页(带真实件的二维码内容)
await page.goto(HOST + '/#/login', { timeout: 60000 })
await page.waitForTimeout(800)
await page.evaluate((arg) => {
  localStorage.setItem('mes_token', arg.token)
  localStorage.setItem('mes_user', JSON.stringify(arg.user))
  localStorage.setItem('mes_locale', 'zh-CN')
}, { token: login.data.token, user: login.data.user })
await page.goto(HOST + '/?v=' + Date.now() + '#/panelx/list/MOBILE_SEMI_PRINT/doc?docNo=' + DOC, { timeout: 60000 })
await page.waitForTimeout(3500)
const docPage = await page.evaluate(() => ({
  kv: [...document.querySelectorAll('.sd-kv')].map((n) => (n.textContent || '').replace(/\s+/g, ' ').trim()),
  lines: [...document.querySelectorAll('.sd-line')].map((n) => (n.textContent || '').replace(/\s+/g, ' ').trim()),
}))
console.log('docPage =', JSON.stringify(docPage))
console.log('shot doc =', await page.screenshot({ path: `${OUT}/42-semi-print-doc-weight-qr.png` }))

await task.finish({ keep: [] })
