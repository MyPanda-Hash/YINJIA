// round-02: 新增一张空白草稿 → 填 生产量=100 / 不合格品数量=12 → 看「不合格品比例」是否自动算出
const task = await taskSpace('qc-bh-qty-ratio-20261203')
const page = task.page('p1')
await page.click("text=新增", { label: '新增一张草稿' })
await page.waitForTimeout(2500)
const doc = await page.evaluate(() => ({
  no: (document.querySelector('.as-docno, .docno, .as-title-no')?.textContent || '').trim(),
  hash: location.hash,
  labels: [...document.querySelectorAll('.as-table .q-pair')].map((p) => (p.querySelector('.q-label')?.textContent || '').trim()).filter(Boolean),
}))
console.log('新增后:', JSON.stringify(doc))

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
  await page.waitForTimeout(200)
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.type(String(value))
  await page.keyboard.press('Tab')
  await page.waitForTimeout(400)
}

await fillCell('生产量', 100)
await fillCell('不合格品数量', 12)
const state = await page.evaluate(() => {
  const q = (lb) => {
    const p = [...document.querySelectorAll('.as-table .q-pair')]
      .find((n) => (n.querySelector('.q-label')?.textContent || '').trim() === lb)
    return {
      label: lb,
      value: p?.querySelector('input, textarea')?.value ?? null,
      text: (p?.querySelector('.q-value')?.textContent || '').trim(),
      html: (p?.querySelector('.q-value')?.innerHTML || '').slice(0, 240),
    }
  }
  return { prod: q('生产量'), ng: q('不合格品数量'), ratio: q('不合格品比例') }
})
console.log(JSON.stringify(state, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/qc-bh-qty-ratio-20261203/round-02-ratio.png' })
