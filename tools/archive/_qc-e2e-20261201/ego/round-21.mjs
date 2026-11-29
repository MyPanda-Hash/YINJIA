// 第 5 轮:品质监控里按本次批次定位(搜索物料编码 YJ-XH-002),截图取证
const task = await taskSpace('qc-e2e-20261201')
const page = task.page('p1')
await page.goto('http://36.140.66.163:8090/#/qc/flowMonitor', { timeout: 60000 })
await page.waitForTimeout(7000)

const typed = await page.evaluate(() => {
  const inp = [...document.querySelectorAll('input')].find((i) => (i.placeholder || '').includes('搜索单号'))
  if (!inp) return false
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(inp, 'YJ-XH-002')
  inp.dispatchEvent(new Event('input', { bubbles: true }))
  inp.dispatchEvent(new Event('change', { bubbles: true }))
  inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, bubbles: true }))
  return true
})
console.log('搜索框命中=' + typed)
await page.waitForTimeout(4000)

// 切到「列表」视图,按行读文本(卡片视图里节点文字散落)
const clickText = async (t) => {
  const ok = await page.evaluate((txt) => {
    const el = [...document.querySelectorAll('button, .el-radio-button__inner, .el-tabs__item, span, a')]
      .find((e) => (e.textContent || '').replace(/\s+/g, ' ').trim() === txt)
    if (!el) return false
    el.click()
    return true
  }, t)
  await page.waitForTimeout(2500)
  return ok
}
console.log('切换列表=' + (await clickText('列表')))

const dump = await page.evaluate(() => {
  const txt = (document.body.innerText || '').replace(/\s+/g, ' ')
  return {
    counters: txt.slice(txt.indexOf('批次行数'), txt.indexOf('批次行数') + 160),
    hasOurBatch: txt.includes('20261129'),
    hasOurInsp: txt.includes('IJ-2026-11-0027'),
    hasOurTc: txt.includes('TCI-2026-11-0002'),
    hasOurIn: txt.includes('PI-2026-11-0179'),
    cards: [...document.querySelectorAll('.qc-row, .qf-row, .flow-row, .el-card, [class*="row-item"], [class*="batch"]')]
      .map((e) => (e.textContent || '').replace(/\s+/g, ' ').trim())
      .filter((t) => t.includes('YJ-XH-002') || t.includes('20261129'))
      .slice(0, 3),
  }
})
console.log(JSON.stringify(dump, null, 2).slice(0, 2500))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/qc-e2e-20261201/round-21-our-batch.png' })
