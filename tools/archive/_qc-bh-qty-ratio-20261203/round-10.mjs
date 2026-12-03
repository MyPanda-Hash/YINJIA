// round-10: 比例格不折行验证(在既有草稿上**只填不保存**,取完证刷新丢弃)
const task = await taskSpace('qc-bh-qty-ratio-20261203')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/QC_BHC', { timeout: 30000 })
await page.waitForTimeout(4000)
await page.click('text="BHC-2026-11-0005"', { label: '选一张既有草稿(只填不存)' })
await page.waitForTimeout(2000)

async function fillCell(label, value) {
  const box = await page.evaluate((lb) => {
    const p = [...document.querySelectorAll('.as-table .q-pair')]
      .find((n) => (n.querySelector('.q-label')?.textContent || '').trim() === lb)
    const input = p?.querySelector('input, textarea')
    if (!input) return null
    const r = input.getBoundingClientRect()
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
  }, label)
  if (!box) throw new Error('找不到格子:' + label)
  await page.mouse.click(box.x, box.y, { label: '点进' + label })
  await page.waitForTimeout(150)
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.type(String(value))
  await page.keyboard.press('Tab')
  await page.waitForTimeout(350)
}

await fillCell('生产量', 1000)
await fillCell('不合格品数量', 125)
const m = await page.evaluate(() => {
  const p = [...document.querySelectorAll('.as-table .q-pair')]
    .find((n) => (n.querySelector('.q-label')?.textContent || '').trim() === '不合格品比例')
  const el = p.querySelector('.q-calc')
  const cs = getComputedStyle(el)
  return {
    text: (el.textContent || '').trim(),
    clientW: el.clientWidth,
    scrollW: el.scrollWidth,
    clientH: el.clientHeight,
    lineH: cs.lineHeight,
    whiteSpace: cs.whiteSpace,
    wordBreak: cs.wordBreak,
  }
})
console.log('比例格:', JSON.stringify(m, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/qc-bh-qty-ratio-20261203/round-10-ratio-nowrap.png' })
// 不保存:直接离开页面(改动留在浏览器里,库里不动)
await page.goto('http://localhost:5173/#/panelx/list/QC_BHCP', { timeout: 30000 })
await page.waitForTimeout(2000)
console.log('已离开(未保存)')
