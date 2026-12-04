// round-44.mjs — 诊断:左列表 0 张是接口问题还是页面没刷新?直接打 /px/mix/records
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')
await page.waitForTimeout(500)
const out = await page.evaluate(async () => {
  const token = localStorage.getItem('mes_token') || ''
  const r = await fetch('/api/px/mix/records?pageNo=1&pageSize=20', { headers: { Authorization: 'Bearer ' + token } })
  const text = await r.text()
  let j = null
  try { j = JSON.parse(text) } catch { /* ignore */ }
  return {
    status: r.status,
    totalSize: j?.totalSize,
    docs: (j?.list || []).map((d) => d['单据编号']).slice(0, 8),
    raw: text.slice(0, 160),
  }
})
console.log(JSON.stringify(out, null, 2))
// 页面再点一次查询,看是否恢复
await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const btn = [...document.querySelectorAll('.mr-side-btns button')].find((b) => txt(b).includes('查询'))
  if (btn) btn.click()
})
await page.waitForTimeout(3000)
const after = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return { count: txt(document.querySelector('.mr-side-count') || {}), nos: [...document.querySelectorAll('.mr-doc-no')].map(txt) }
})
console.log('点查询后: ' + JSON.stringify(after))
