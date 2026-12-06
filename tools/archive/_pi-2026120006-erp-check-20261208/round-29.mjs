// v18:不依赖列表定位,直接在页面会话里调 /px/batchFlow/lines,确认正式库会话下的真实数字
const task = await taskSpace('pi-shot-r29')
const page = task.page('p1')
const log = (...a) => console.log('[ego]', ...a)
const PO = 'YJ-20261123-05'

await page.goto('http://36.140.66.163:8090/#/panelx/list/PU_ORDER', { timeout: 45000 })
await page.waitForTimeout(12000)

const storage = await page.evaluate(() => {
  const out = {}
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); out[k] = String(localStorage.getItem(k)).slice(0, 60) } } catch (e) {}
  return out
})
log('localStorage keys:', JSON.stringify(Object.keys(storage)))

const result = await page.evaluate(async (po) => {
  const keys = Object.keys(localStorage)
  const tk = keys.map((k) => localStorage.getItem(k)).find((v) => typeof v === 'string' && v.split('.').length === 3 && v.length > 60)
  const headers = { 'Content-Type': 'application/json' }
  if (tk) headers.Authorization = 'Bearer ' + tk
  const r = await fetch('/api/px/batchFlow/lines', {
    method: 'POST', headers,
    body: JSON.stringify({ sourcePanel: 'PU_ORDER', targetPanel: 'QC_RECV', sourceNo: po }),
  })
  const txt = await r.text()
  let lines = []
  try { lines = JSON.parse(txt)?.data?.lines || [] } catch (e) {}
  return {
    status: r.status, hasToken: !!tk,
    lines: lines.map((l) => ({
      行号: l['行号'], 数量: l['数量'], 已送: l['已送数量'], 已退回: l['已退回数量'],
      剩余: l['剩余数量'], 可送上限: l['可送上限'], 金蝶未入库: l['金蝶未入库数量'],
    })),
    raw: lines.length ? '' : txt.slice(0, 200),
  }
}, PO)
console.log(JSON.stringify(result, null, 2))

// 顺便记一下当前工厂
const fac = await page.evaluate(() => {
  const el = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && /YINJIA-MES/.test((e.textContent || '').replace(/\s+/g, ' ').trim()))
  return el ? (el.textContent || '').replace(/\s+/g, ' ').trim() : ''
})
log('factory:', fac)
await task.finish({ keep: [] })
