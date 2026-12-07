const task = await taskSpace('wo-filter-single-20261204')
const page = task.page('p1')
await page.waitForTimeout(300)

const isOpen = await page.evaluate(() => {
  const el = document.querySelector('.wol-filter-pop')
  return !!el && el.getBoundingClientRect().height > 0
})
if (!isOpen) {
  await page.click('.wol-filter-btn', { label: '打开筛选' })
  await page.waitForTimeout(900)
}

const shot = async (name, rect) => {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await page.waitForTimeout(300)
  } catch (e) {
    console.log('restore skip: ' + e.message)
  }
  await page.screenshot({ path: `C:/Users/vigna/ego/wo-filter-single-20261204/${name}.png`, clip: rect })
}

const popRect = await page.evaluate(() => {
  const el = document.querySelector('.wol-filter-pop')
  const r = el.getBoundingClientRect()
  return { x: Math.round(r.x) - 6, y: Math.round(r.y) - 6, width: Math.round(r.width) + 12, height: Math.round(r.height) + 12 }
})
await shot('round-02-popover', popRect)

// 点「未排产」→ 看按钮文案 + 结果条数 + 表体行数
const pick = async (label) => {
  await page.evaluate((t) => {
    const b = [...document.querySelectorAll('.wol-filter-pop .el-radio-button__inner')].find((x) => (x.textContent || '').trim() === t)
    if (b) b.click()
  }, label)
  await page.waitForTimeout(700)
  return page.evaluate(() => ({
    btn: (document.querySelector('.wol-filter-btn') || {}).innerText,
    btnOn: (document.querySelector('.wol-filter-btn') || {}).className,
    hit: (document.querySelector('.wol-filter-hit') || {}).innerText,
    tableRows: document.querySelectorAll('.wol-table .el-table__body tbody tr.el-table__row').length,
    states: [...new Set([...document.querySelectorAll('.wol-table .el-table__body tbody tr.el-table__row')]
      .map((tr) => {
        const cells = [...tr.querySelectorAll('td')]
        return (cells[cells.length - 3] || {}).innerText
      }))].slice(0, 6),
  }))
}
console.log('未排产 →', JSON.stringify(await pick('未排产')))
await shot('round-03-picked-unscheduled', popRect)
console.log('已排产 →', JSON.stringify(await pick('已排产')))
console.log('已完工 →', JSON.stringify(await pick('已完工')))
console.log('全部   →', JSON.stringify(await pick('全部')))
await shot('round-04-reset', popRect)

// 关掉弹层,收尾
await page.evaluate(() => document.body.click())
await page.waitForTimeout(400)
await task.finish({ keep: [] })
