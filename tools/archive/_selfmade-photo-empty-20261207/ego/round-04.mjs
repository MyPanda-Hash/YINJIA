// 2026-12-07 round-04:探针数据已种进测试库(会话登录工厂 = YJ_TEST),再跑一次列表页
const OUT = 'C:/Users/Lenovo/ego/selfmade-photo-empty-20261207'

const entry = (await listTaskSpaces()).find((s) => s.name === 'selfmade-photo-empty-20261207')
const task = entry ? await taskSpace(entry.id) : await taskSpace('selfmade-photo-empty-20261207')
const page = task.page('p1')

await page.cdp('Emulation.setDeviceMetricsOverride', {
  width: 430, height: 2400, deviceScaleFactor: 2, mobile: true,
})
await page.goto('http://127.0.0.1:8090/#/panelx/list/MOBILE_SELFMADE_PHOTO', { timeout: 30000 })
await page.waitForTimeout(5000)

const probe = await page.evaluate(async () => {
  const token = localStorage.getItem('mes_token') || ''
  const factory = localStorage.getItem('mes_factory') || ''
  const r = await fetch('/api/px/selfmade/docs', {
    credentials: 'include',
    headers: token ? { Authorization: token.startsWith('Bearer') ? token : 'Bearer ' + token } : {},
  })
  const txt = await r.text()
  let j = null
  try { j = JSON.parse(txt) } catch { /* ignore */ }
  return {
    factory,
    status: r.status,
    条数: j?.条数 ?? null,
    list: (j?.list || []).map((d) => ({ 单据编号: d.单据编号, 行数: d.行数, 状态: d.状态, 材料名: d.材料名 })),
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

const shot = await page.screenshot({ path: `${OUT}/round-04.png` })
console.log(JSON.stringify({ probe, ui, shot }, null, 2))
