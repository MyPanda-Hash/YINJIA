// round-71.mjs — ② 混料记录扫码:给 PL2611170001 造 2 件 → 用它标签码里的「物料编码|批次号」反查
//      (页面输入框里直接贴码,和扫码枪同一路径)
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/MOBILE_MIX_QUERY', { timeout: 60000 })
await page.waitForTimeout(4000)

const made = await page.evaluate(async () => {
  const token = localStorage.getItem('mes_token') || ''
  const post = async (url, body) => {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(body),
    })
    return { status: r.status, json: JSON.parse(await r.text()) }
  }
  const a = await post('/api/px/semi/print/weigh', { 混料单号: 'PL2611170001', 重量: 1.5, 来源: 'MIX' })
  const b = await post('/api/px/semi/print/weigh', { 混料单号: 'PL2611170001', 重量: 1.52, 来源: 'MIX' })
  const doc = await (await fetch('/api/px/semi/print/doc?docNo=PL2611170001', { headers: { Authorization: 'Bearer ' + token } })).json()
  const d = doc?.data || doc || {}
  const piece = (d.明细 || [])[0] || {}
  return {
    a: { status: a.status, id: a.json?.data?.行id, 批次号: a.json?.data?.批次号 },
    b: { status: b.status, id: b.json?.data?.行id },
    产品编码: d.产品编码, 批次号: piece.批次号, 件数: (d.明细 || []).length,
    qr: `${d.产品编码}|${piece.批次号}|1.5`,
  }
})
console.log('造件: ' + JSON.stringify(made))

// 页面输入二维码整串 → 查询
const typed = await page.evaluate(async (qr) => {
  const input = document.querySelector('.mq-row input')
  if (!input) return { ok: false }
  const setVal = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setVal.call(input, qr)
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', bubbles: true }))
  return { ok: true }
}, made.qr)
await page.waitForTimeout(3000)
const shown = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    labels: [...document.querySelectorAll('.mq-kv')].map(txt).slice(0, 8),
    cards: [...document.querySelectorAll('.mq-card .mq-sec')].map(txt),
    pieces: [...document.querySelectorAll('.mq-piece')].map(txt).slice(0, 4),
    lines: [...document.querySelectorAll('.mq-line')].map(txt).slice(0, 5),
    empty: txt(document.querySelector('.mq-empty') || ''),
  }
})
console.log('扫码结果: ' + JSON.stringify({ typed, shown }, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-paper-20261206/r71-semi-lookup.png' })
