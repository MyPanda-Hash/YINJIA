// round-06: 清空生产量但留着不合格品数量 → 保存应被拦(提示先填生产量)
const task = await taskSpace('qc-bh-qty-ratio-20261203')
const page = task.page('p1')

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
  if (String(value)) await page.keyboard.type(String(value))
  else await page.keyboard.press('Delete')
  await page.keyboard.press('Tab')
  await page.waitForTimeout(400)
}

await fillCell('生产量', '')
const before = await page.evaluate(() => {
  const q = (lb) => {
    const p = [...document.querySelectorAll('.as-table .q-pair')]
      .find((n) => (n.querySelector('.q-label')?.textContent || '').trim() === lb)
    return (p?.querySelector('.q-value')?.textContent || '').trim()
  }
  return { prod: q('生产量'), ng: q('不合格品数量'), ratio: q('不合格品比例') }
})
console.log('清空生产量后:', JSON.stringify(before))
await page.click('text="保存"', { label: '点保存' })
await page.waitForTimeout(1500)
const after = await page.evaluate(() => ({
  messages: [...document.querySelectorAll('.el-message')].map((m) => m.textContent.trim()),
}))
console.log('点保存后:', JSON.stringify(after, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/qc-bh-qty-ratio-20261203/round-06-no-prod.png' })
// 复原成合规值(不留半截数据)
await fillCell('生产量', 100)
await page.click('text="保存"', { label: '复原后保存' })
await page.waitForTimeout(2000)
const restored = await page.evaluate(() => ({
  messages: [...document.querySelectorAll('.el-message')].map((m) => m.textContent.trim()),
  ratio: ([...document.querySelectorAll('.as-table .q-pair')]
    .find((n) => (n.querySelector('.q-label')?.textContent || '').trim() === '不合格品比例')
    ?.querySelector('.q-value')?.textContent || '').trim(),
}))
console.log('复原保存后:', JSON.stringify(restored, null, 2))
