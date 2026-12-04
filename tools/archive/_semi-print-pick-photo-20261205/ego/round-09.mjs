// round-09:批次号/生产日期按"半成品过秤那天"生成;补打印沿用第一次那套(重量/批次/日期)
// 另:标签上的批次 = 件批次 → 领料扫标签走"精确匹配"而不是兜底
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
console.log('称重返回 =', JSON.stringify([w1.data, w2.data].map((d) => ({ 序号: d?.序号, 重量: d?.重量, 批次号: d?.批次号, 生产日期: d?.生产日期, 码: d?.二维码内容 }))))

const doc = await call('/px/semi/print/doc?docNo=' + DOC)
const d = doc.data || {}
console.log('单据抬头 =', JSON.stringify({ 批次号: d.批次号, 件数: d.件数, 件重合计: d.件重合计 }))
console.log('件 =', JSON.stringify((d.明细 || []).map((p) => ({ 序号: p.序号, 重量: p.重量, 批次号: p.批次号, 生产日期: p.生产日期, 码: p.二维码内容 }))))

// 列表卡片上的批次也应该是"称重那天生成的"
const open = await call('/px/semi/print/open?days=90')
console.log('未打印组 =', JSON.stringify((open.list || []).filter((x) => x.混料单号 === DOC).map((x) => ({ 批次号: x.批次号, 状态: x.状态, 件数: x.件数, 待打: x.未打印件数 }))))

// 领料:用"真实标签"(件上的批次+重量)扫,必须精确命中那一件
const piece = (d.明细 || [])[1]
const scan = await call('/px/semi/pick/scan', {
  method: 'POST',
  body: { 编码: d.产品编码, 批次号: piece?.批次号 || '', 重量: piece?.重量, 二维码内容: piece?.二维码内容 },
})
console.log('扫第 2 件的标签 =', JSON.stringify({ 匹配: scan.data?.匹配, 件id: scan.data?.打印记录id, 按重量匹配: scan.data?.['按重量匹配'], 重量: scan.data?.重量, 提示: scan.data?.提示 }))

// 补打印:再打一次第 1 件(件级打印次数 +1),数据(重量/批次/日期)必须一字不变
const p1 = (d.明细 || [])[0]
const rep = await call('/px/semi/print/printed', { method: 'POST', body: { 行id: p1.行id } })
const doc2 = await call('/px/semi/print/doc?docNo=' + DOC)
const p1b = (doc2.data.明细 || [])[0]
console.log('补打印后第 1 件 =', JSON.stringify({
  打印次数: rep.data?.打印次数, 重量: p1b.重量, 批次号: p1b.批次号, 生产日期: p1b.生产日期, 码: p1b.二维码内容,
  与补打前一致: p1b.重量 === p1.重量 && p1b.批次号 === p1.批次号 && p1b.生产日期 === p1.生产日期,
}))

// 页面截图(抬头批次 / 件上的批次与生产日期)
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
const ui = await page.evaluate(() => ({
  kv: [...document.querySelectorAll('.sd-kv')].map((n) => (n.textContent || '').replace(/\s+/g, ' ').trim()),
  lines: [...document.querySelectorAll('.sd-line')].map((n) => (n.textContent || '').replace(/\s+/g, ' ').trim()),
}))
console.log('单据页 =', JSON.stringify(ui))
console.log('shot =', await page.screenshot({ path: `${OUT}/44-semi-print-batch-weighday.png` }))
await task.finish({ keep: [] })
