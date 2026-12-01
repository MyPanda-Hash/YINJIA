/**
 * round-03.mjs — 诊断:左栏「共有数据 0 条」是环境问题(测试库结构陈旧)还是我改的东西(2026-12-02)
 *
 * 只看两件事:
 *   ① /api/px/queryFormDataList 对 QC_RECV / QC_INSP 的真实响应(状态码 + body 前 400 字);
 *   ② /api/px/getPanelConfig 的响应(标题空 ⇒ 配置没拿到)。
 * 顺带把「登录工厂」切到 YINJIA-MES(正式库)后重测一遍,判断是不是测试库脏。
 */
const task = await taskSpace('rail-expand-po-20261202')
const page = task.page('p1')
const OUT = 'C:/Users/Lenovo/ego/rail-expand-po-20261202'

async function shot(name) {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) {
      await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    }
    await page.waitForTimeout(400)
  } catch (e) { console.log('restore skip: ' + e.message) }
  await page.screenshot({ path: `${OUT}/${name}.png` })
}

const cfg = await page.fetch('/api/px/getPanelConfig?panelCode=QC_RECV', { timeout: 15000 })
console.log('=== getPanelConfig(QC_RECV) ===', cfg.status)
console.log(String(cfg.body).slice(0, 400))

const list = await page.fetch('/api/px/queryFormDataList', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ panelCode: 'QC_RECV', condition: {}, pageNo: 1, pageSize: 5 }),
  timeout: 20000,
})
console.log('=== queryFormDataList(QC_RECV) ===', list.status)
console.log(String(list.body).slice(0, 800))

const cfg2 = await page.fetch('/api/px/getPanelConfig?panelCode=QC_INSP', { timeout: 15000 })
console.log('=== getPanelConfig(QC_INSP) ===', cfg2.status)
console.log(String(cfg2.body).slice(0, 300))

const list2 = await page.fetch('/api/px/queryFormDataList', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ panelCode: 'QC_INSP', condition: {}, pageNo: 1, pageSize: 5 }),
  timeout: 20000,
})
console.log('=== queryFormDataList(QC_INSP) ===', list2.status)
console.log(String(list2.body).slice(0, 800))

// 登录态/工厂
const who = await page.evaluate(() => ({
  hash: location.hash,
  factoryText: (document.querySelector('.topbar')?.innerText || '').replace(/\s+/g, ' ').slice(0, 60),
  tokens: Object.keys(localStorage).filter((k) => /token|user|factory|db/i.test(k)).map((k) => k + '=' + String(localStorage.getItem(k)).slice(0, 40)),
}))
console.log('=== 登录态 ===')
console.log(JSON.stringify(who, null, 2))
await shot('round-03-state')

await task.finish({ keep: [] })
