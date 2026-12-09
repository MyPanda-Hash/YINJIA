/**
 * round-01.mjs — 核对送货单(无金额/合单)与采购订单(有金额)三张纸的表头(2026-12-16)。
 * 只用生成的静态纸面 HTML(不点 window.print),截图 + DOM 取数两路证据。
 */
const task = await taskSpace('delivery-duedate-20261216')
const page = task.page('p1')
const dir = 'D:/YINJIA-main/_scratch/ego-delivery-duedate-20261216'

async function shoot(file, out) {
  await page.goto(`file:///${dir}/${file}`, { timeout: 30000 })
  await page.waitForTimeout(400)
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await page.waitForTimeout(300)
  } catch (e) { console.log('restore skip: ' + e.message) }
  const info = await page.evaluate(() => ({
    title: document.title,
    th: [...document.querySelectorAll('table thead th')].map((el) => (el.textContent || '').trim()),
    firstRowTds: [...document.querySelectorAll('table tbody tr:first-child td')].map((el) => (el.textContent || '').trim()),
    hasDueDate: [...document.querySelectorAll('table thead th')].some((el) => (el.textContent || '').trim() === '交期要求'),
    tableBox: (() => { const r = document.querySelector('table')?.getBoundingClientRect(); return r ? { w: Math.round(r.width), h: Math.round(r.height) } : null })(),
  }))
  await page.screenshot({ path: `${dir}/${out}` })
  return info
}

const out = {}
out.noamount = await shoot('a-noamount.html', 'shot-a-noamount.png')
out.merged = await shoot('b-merged.html', 'shot-b-merged.png')
out.amount = await shoot('c-amount.html', 'shot-c-amount.png')
console.log(JSON.stringify(out, null, 2))
task.finish({ keep: [] })
