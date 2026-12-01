// round-10:精确搜一张「没有金蝶回传执行量」的老单,确认退回显示本系统剩余(灰斜体*)
const task = await taskSpace('merge-pick-kdqty-20261202')
const page = task.page('p1')
await page.evaluate(() => { location.hash = '#/panelx/list/PU_ORDER' })
await page.waitForTimeout(6000)

await page.evaluate(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const group = [...document.querySelectorAll('.tb-group')].find((g) => txt(g).startsWith('生单'))
  ;(group?.querySelector('.tb-caret') || group)?.click()
  await sleep(900)
  const mergeEl = [...document.querySelectorAll('body *')].find((el) => txt(el) === '合单生单')
  mergeEl?.click()
  await sleep(1500)
})

// 先看接口原始返回:该行到底有没有 金蝶未入库数量 这个键
const api = await page.evaluate(async () => {
  const r = await fetch('/api/px/voucherFlow/sources', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sourcePanel: 'PU_ORDER', targetPanel: 'QC_RECV', sourceKey: 'items',
      keyword: 'YJ-20260916-02', condition: {}, pageNo: 1, pageSize: 20,
    }),
  })
  const j = await r.json()
  const list = j?.data?.list || []
  const doc = list.find((d) => String(d['编号'] || d['单据编号']) === 'YJ-20260916-02')
  const it = doc?.detail?.items?.[0] || null
  return {
    httpStatus: r.status,
    docs: list.map((d) => String(d['编号'])),
    keys: it ? Object.keys(it) : null,
    item: it ? {
      行号: it['行号'], 物料编码: it['物料编码'], 数量: it['数量'],
      剩余数量: it['剩余数量'], 可送上限: it['可送上限'],
      金蝶未入库数量: it['金蝶未入库数量'], 已完成: it['已完成'],
    } : null,
  }
})
console.log('API: ' + JSON.stringify(api, null, 2))

await page.evaluate(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const input = document.querySelector('.el-dialog input[placeholder*="关键字"]')
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  setVal(input, 'YJ-20260916-02')
  ;[...document.querySelectorAll('.el-dialog button')].find((b) => (b.textContent || '').includes('查询'))?.click()
  await sleep(2500)
})

const rows = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const box = [...document.querySelectorAll('.el-dialog')].find((d) => txt(d).includes('选择采购订单'))
  return [...box.querySelectorAll('.el-table__body tbody tr')].map((tr) => {
    const vals = [...tr.querySelectorAll('td')].map(txt)
    const span = [...tr.querySelectorAll('td span')].find((s) => s.hasAttribute('title'))
    return {
      vals,
      kd: span ? (span.textContent || '').trim() : null,
      cls: span ? span.className : null,
      title: span ? span.getAttribute('title') : null,
    }
  })
})
console.log('ROWS: ' + JSON.stringify(rows, null, 2))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-kdqty-20261202/round-10-fallback.png' })
console.log('shot saved')
