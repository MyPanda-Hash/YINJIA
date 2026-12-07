const task = await taskSpace('yj-occ-col-20261212')
const page = task.page('p1')
const txt = (s) => String(s || '').replace(/\s+/g, ' ').trim()

// 点占用单据里的单号 → 跳那张单
await page.click('loc=css:.el-dialog .odd-no', { label: '点单号跳转' })
await page.waitForTimeout(9000)

const out = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const rail = document.querySelector('.doc-select-rail')
  const active = rail ? [...rail.querySelectorAll('tr')].find((r) => r.classList.contains('active')) : null
  const panels = [...document.querySelectorAll('.el-tabs__item, .tab')].map((t) => txt(t)).filter(Boolean).slice(0, 6)
  return {
    hash: location.hash,
    search: location.search,
    activeRow: active ? txt(active).slice(0, 90) : '(无)',
    tabs: panels,
    dialogTitles: [...document.querySelectorAll('.el-dialog__title')].map((t) => txt(t)),
  }
})
console.log(JSON.stringify(out, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) {}
await page.screenshot({ path: 'C:/Users/Lenovo/ego/yj-occ-col-20261212/round-17-jump.png' })
