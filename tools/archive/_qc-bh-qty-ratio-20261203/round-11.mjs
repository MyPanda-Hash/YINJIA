// round-11: 硬刷新后复测(配置/labelW 改动需要整页重载;hash 路由的 goto 不会重载)
const task = await taskSpace('qc-bh-qty-ratio-20261203')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/QC_BHC', { timeout: 30000 })
await page.reload({ timeout: 30000 })
await page.waitForTimeout(4500)
await page.click('text="BHC-2026-11-0005"', { label: '选既有草稿(只填不存)' })
await page.waitForTimeout(2500)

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
  const cell = (lb) => {
    const p = [...document.querySelectorAll('.as-table .q-pair')]
      .find((n) => (n.querySelector('.q-label')?.textContent || '').trim() === lb)
    return p
  }
  const p = cell('不合格品比例')
  const el = p.querySelector('.q-calc')
  const label = p.querySelector('.q-label')
  const cs = getComputedStyle(el)
  return {
    text: (el.textContent || '').trim(),
    ratioCell: { clientW: el.clientWidth, scrollW: el.scrollWidth, clientH: el.clientHeight },
    labelW: label.getBoundingClientRect().width,
    labelH: label.getBoundingClientRect().height,
    labelText: (label.textContent || '').trim(),
    whiteSpace: cs.whiteSpace,
    fontSize: cs.fontSize,
  }
})
console.log('比例格:', JSON.stringify(m, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/qc-bh-qty-ratio-20261203/round-11-ratio-nowrap.png' })
await page.goto('http://localhost:5173/#/panelx/list/QC_BHCP', { timeout: 30000 })
await page.waitForTimeout(1500)
console.log('已离开(未保存)')
