// round-61.mjs — 有件的单:补打标识卡 → 打印层出 N 张、逐件累加打印次数
//   (先调 /px/semi/print/weigh 给 PL2611180001 加 2 件;window.print 已被桩替换)
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')
await page.waitForTimeout(300)

// ① 造 2 件(测试库;跑完会清理)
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
  const a = await post('/api/px/semi/print/weigh', { 混料单号: 'PL2611180001', 重量: 1.5, 来源: 'MIX' })
  const b = await post('/api/px/semi/print/weigh', { 混料单号: 'PL2611180001', 重量: 1.52, 来源: 'MIX' })
  return { a: { status: a.status, 行id: a.json?.data?.行id, 序号: a.json?.data?.序号 }, b: { status: b.status, 行id: b.json?.data?.行id } }
})
console.log('造件: ' + JSON.stringify(made))

// ② 刷新列表再点「补打标识卡」
await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const refresh = [...document.querySelectorAll('.mm-refresh, button')].find((b) => txt(b).includes('刷新'))
  if (refresh) refresh.click()
})
await page.waitForTimeout(2500)
await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const head = [...document.querySelectorAll('.mm-grp-head')].find((el) => txt(el).includes('已完成'))
  if (head && !document.querySelector('.mm-doc.is-done')) head.click()
})
await page.waitForTimeout(800)

// 桩(刷新后页面未变,window.print 仍是桩;保险起见再设一次)
await page.evaluate(() => {
  window.__printCalls = 0
  window.__printHtml = ''
  window.print = () => {
    window.__printCalls += 1
    const layer = document.querySelector('.yj-print-layer, [id^="yj-print"]')
    window.__printHtml = layer ? layer.innerHTML : document.body.innerHTML.slice(0, 2000)
  }
})

const clicked = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const row = [...document.querySelectorAll('.mm-doc.is-done')].find((el) => txt(el.querySelector('.mm-doc-no')) === 'PL2611180001')
  const btn = row && row.querySelector('.mm-reprint')
  if (btn) { btn.click(); return true }
  return false
})
await page.waitForTimeout(3500)
const out = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const html = window.__printHtml || ''
  return {
    printCalls: window.__printCalls || 0,
    labelPages: (html.match(/class="lb-page"|class="semi-label"|page-break/g) || []).length,
    htmlHead: html.replace(/\s+/g, ' ').slice(0, 260),
    msg: [...document.querySelectorAll('.el-message, .mm-ok, .mm-err')].map(txt).filter(Boolean),
  }
})
console.log('补打结果: ' + JSON.stringify({ clicked, out }, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-paper-20261206/r61-reprint.png' })
