// round-31.mjs — 扫码确认完(已按电子秤读数确认 2 项)→ 提交并出纸,看纸面上的「配方版本号」
//   提交走页面同一条 /api/px/mix/save(带工艺参数),然后打开混料记录看纸面
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/MOBILE_MIX_SCAN/doc?wo=GD-2026-11-0007&line=5', { timeout: 60000 })
await page.waitForTimeout(4500)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }

const pre = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return { progress: txt(document.querySelector('.mp-kv:last-child') || {}), kvs: [...document.querySelectorAll('.mp-kv')].map(txt).slice(-3) }
})
console.log('确认后进度: ' + JSON.stringify(pre))

const saved = await page.evaluate(async () => {
  const token = localStorage.getItem('mes_token') || ''
  const r = await fetch('/api/px/mix/save', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({
      工单号: 'GD-2026-11-0007', 工单行号: 5,
      开始时间: '2026-12-04 11:40', 结束时间: '2026-12-04 12:05',
      转速: '1200', 物料水分: '8.5%',
    }),
  })
  const j = JSON.parse(await r.text())
  return { status: r.status, 单据编号: j?.data?.单据编号, 明细: j?.data?.明细 }
})
console.log('提交结果: ' + JSON.stringify(saved))

// 打开电脑端「混料记录」→ 刷新 → 选这张单 → 抓纸面
await page.goto('http://127.0.0.1:8090/#/panelx/list/WO_MIXING_LIST', { timeout: 60000 })
await page.waitForTimeout(4000)
await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const btn = [...document.querySelectorAll('.mr-side-btns button')].find((b) => txt(b).includes('查询'))
  if (btn) btn.click()
})
await page.waitForTimeout(2500)
const clicked = await page.evaluate((no) => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const doc = [...document.querySelectorAll('.mr-doc')].find((el) => txt(el.querySelector('.mr-doc-no')) === no)
  if (doc) { doc.click(); return true }
  return false
}, saved.单据编号 || '')
await page.waitForTimeout(3000)
const sheet = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const rows = [...document.querySelectorAll('.mr-sheet tbody tr')]
  const first = rows[0] ? [...rows[0].querySelectorAll('td')] : []
  return {
    picked: txt(document.querySelector('.mr-picked') || ''),
    headers: [...document.querySelectorAll('.mr-sheet thead th')].map(txt).join('|'),
    docCells: first.filter((td) => td.classList.contains('mr-doc-cell')).map((td) => txt(td)),
    lines: rows.map((tr) => [...tr.querySelectorAll('.mr-line-cell')].map(txt)),
  }
})
console.log('纸面: ' + JSON.stringify({ clicked, sheet }, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-paper-20261206/r31-paper-versioned.png' })
