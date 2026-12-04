// round-72.mjs — 诊断半成品反查:直接打接口 + 看页面错信
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')
await page.waitForTimeout(300)
const out = await page.evaluate(async () => {
  const token = localStorage.getItem('mes_token') || ''
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const r = await fetch('/api/px/mix/bySemi?code=A-45-01&batch=20261204', { headers: { Authorization: 'Bearer ' + token } })
  const text = await r.text()
  let j = null
  try { j = JSON.parse(text) } catch { /* ignore */ }
  return {
    status: r.status,
    err: txt(document.querySelector('.mq-err') || ''),
    keys: j ? Object.keys(j.data || j) : [],
    件: (j?.data?.件 || []).length,
    单据: (j?.data?.单据 || []).map((d) => ({ 单号: d.单据编号, 明细: (d.明细 || []).length, 件数: d.件数 })),
    raw: text.slice(0, 300),
  }
})
console.log(JSON.stringify(out, null, 2))
