const task = await taskSpace('wol-dayplan-lock-20261203')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/prod/plan/workOrderList', { timeout: 30000 })
await page.waitForTimeout(6000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }

// ① 后端二道闸:历史 + 已有报工(行 4211 / 成型 / 2026-11-20)⇒ 应被拒
const api = await page.evaluate(async () => {
  const token = localStorage.getItem('mes_token')
  const h = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
  const r = await fetch('/api/px/scheduleBoard/dayPlan/save', {
    method: 'POST', headers: h,
    body: JSON.stringify({ rows: [{ 工单行id: 4211, 工序: '成型', 生产线: '5号机', 计划日期: '2026-11-20', 计划数量: 123 }] }),
  })
  const text = await r.text()
  return { status: r.status, body: text.slice(0, 300) }
})
console.log('API lock check:', JSON.stringify(api))

const clickCell = async (rowText, dateLabel) => {
  const r = await page.evaluate(({ rowText, dateLabel }) => {
    const ths = [...document.querySelectorAll('th')]
    const idx = ths.findIndex((t) => (t.innerText || '').replace(/\s+/g, '').replace(/-/g, '').includes(dateLabel.replace('-', '')))
    if (idx < 0) return { ok: false, reason: 'th not found', ths: ths.map((t) => (t.innerText || '').trim()).slice(0, 50) }
    const tr = [...document.querySelectorAll('tr')].find((x) => (x.innerText || '').includes(rowText) && x.children.length > idx)
    if (!tr) return { ok: false, reason: 'row not found' }
    const td = tr.children[idx]
    const el = td && td.querySelector('.dp-plan, .dp-out-fill')
    if (!el) return { ok: false, reason: 'cell not found', html: td ? td.innerHTML.slice(0, 120) : null }
    const before = el.textContent.trim()
    el.click()
    return { ok: true, idx, before, cls: el.className }
  }, { rowText, dateLabel })
  await page.waitForTimeout(600)
  const after = await page.evaluate(() => ({
    hasInput: !!document.querySelector('.dp-input'),
    msg: (document.querySelector('.el-message') || {}).innerText || '',
  }))
  return { ...r, ...after }
}

const locked = await clickCell('GD-2026-11-0010', '11-20')
console.log('locked cell click:', JSON.stringify(locked))
await page.screenshot({ path: 'C:/Users/vigna/ego/wol-dayplan-lock-20261203/round-04-locked.png', fullPage: false })
await page.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
await page.waitForTimeout(400)

const shortCell = await clickCell('GD-2026-10-0228', '11-20')
console.log('shortfall cell click:', JSON.stringify(shortCell))
await page.screenshot({ path: 'C:/Users/vigna/ego/wol-dayplan-lock-20261203/round-05-short.png', fullPage: false })
await page.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))

await task.finish({ keep: [] })

