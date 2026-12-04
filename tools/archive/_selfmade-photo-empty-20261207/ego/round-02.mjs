// 2026-12-07 round-02:带临时探针数据再跑一次(验证卡片渲染 + 空壳是否被挡掉)
const OUT = 'C:/Users/Lenovo/ego/selfmade-photo-empty-20261207'

const entry = (await listTaskSpaces()).find((s) => s.name === 'selfmade-photo-empty-20261207')
const task = entry ? await taskSpace(entry.id) : await taskSpace('selfmade-photo-empty-20261207')
const page = task.page('p1')

await page.cdp('Emulation.setDeviceMetricsOverride', {
  width: 430, height: 2400, deviceScaleFactor: 2, mobile: true,
})
await page.goto('http://127.0.0.1:8090/#/panelx/list/MOBILE_SELFMADE_PHOTO', { timeout: 30000 })
await page.waitForTimeout(5000)

// 用页面自己的 fetch(带登录态)对账接口返回
const api = await page.evaluate(async () => {
  const r = await fetch('/api/px/selfmade/docs', { credentials: 'include' })
  const txt = await r.text()
  let j = null
  try { j = JSON.parse(txt) } catch { /* 非 JSON(被前端拦截器包过/登录态问题) */ }
  return {
    status: r.status,
    bodyHead: txt.slice(0, 200),
    条数: j?.条数 ?? j?.data?.条数 ?? null,
    list: (j?.list || j?.data?.list || []).map((d) => ({ no: d.单据编号, 行数: d.行数, 状态: d.状态 })),
  }
})

const ui = await page.evaluate(() => ({
  count: document.querySelector('.sm-sec-num')?.textContent?.trim(),
  cards: [...document.querySelectorAll('.sm-doc')].map((el) => ({
    no: el.querySelector('.sm-doc-no')?.textContent?.trim(),
    tip: el.querySelector('.sm-doc-tip')?.textContent?.trim() || '',
    blank: el.classList.contains('sm-doc-blank'),
    l3: el.querySelector('.sm-doc-l3')?.textContent?.replace(/\s+/g, ' ').trim(),
  })),
}))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }

const shot = await page.screenshot({ path: `${OUT}/round-02.png` })
console.log(JSON.stringify({ api, ui, shot }, null, 2))
