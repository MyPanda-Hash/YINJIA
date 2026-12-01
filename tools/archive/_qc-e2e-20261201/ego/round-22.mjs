// 第 6 轮:品质监控把状态筛成「已完成」,截本次批次(20261129 / YJ-XH-002)的完整链路
const task = await taskSpace('qc-e2e-20261201')
const page = task.page('p1')
await page.goto('http://36.140.66.163:8090/#/qc/flowMonitor', { timeout: 60000 })
await page.waitForTimeout(7000)

// 打开状态下拉
await page.evaluate(() => {
  const sel = [...document.querySelectorAll('.el-select')].find((e) => (e.textContent || '').includes('未完成'))
  if (sel) sel.querySelector('.el-select__wrapper')?.click() || sel.click()
})
await page.waitForTimeout(1200)
// 选「已完成」
const picked = await page.evaluate(() => {
  const opts = [...document.querySelectorAll('.el-select-dropdown__item')]
  const el = opts.find((o) => (o.textContent || '').replace(/\s+/g, '') === '已完成')
  if (!el) return { ok: false, opts: opts.map((o) => (o.textContent || '').trim()).slice(0, 8) }
  el.click()
  return { ok: true }
})
console.log('选已完成=' + JSON.stringify(picked))
await page.waitForTimeout(5000)

const dump = await page.evaluate(() => {
  const t = (document.body.innerText || '').replace(/\s+/g, ' ')
  const i = t.indexOf('20261129')
  return {
    counters: t.slice(t.indexOf('批次行数'), t.indexOf('批次行数') + 130),
    around: i > 0 ? t.slice(Math.max(0, i - 120), i + 420) : '(页面未出现 20261129)',
  }
})
console.log(JSON.stringify(dump, null, 2))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/qc-e2e-20261201/round-22-monitor-done.png' })
