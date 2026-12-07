// round-05: 改成合规值(12 ≤ 100)后保存 → 成功;比例应为 12%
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
  await page.keyboard.type(String(value))
  await page.keyboard.press('Tab')
  await page.waitForTimeout(400)
}

await fillCell('不合格品数量', 12)
const ratio = await page.evaluate(() => ([...document.querySelectorAll('.as-table .q-pair')]
  .find((n) => (n.querySelector('.q-label')?.textContent || '').trim() === '不合格品比例')
  ?.querySelector('.q-value')?.textContent || '').trim())
console.log('合规后 比例 =', ratio)
await page.click('text="保存"', { label: '点保存' })
await page.waitForTimeout(2500)
const saved = await page.evaluate(() => ({
  messages: [...document.querySelectorAll('.el-message')].map((m) => m.textContent.trim()),
  status: (document.querySelector('.as-status, .status-chip, .doc-status')?.textContent || '').trim(),
  titleBar: (document.querySelector('.as-header, .as-docno, .docno')?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120),
  ratio: ([...document.querySelectorAll('.as-table .q-pair')]
    .find((n) => (n.querySelector('.q-label')?.textContent || '').trim() === '不合格品比例')
    ?.querySelector('.q-value')?.textContent || '').trim(),
  railTop: [...document.querySelectorAll('.dsr-row, .rail-row, .doc-rail-row')].slice(0, 2).map((r) => (r.textContent || '').replace(/\s+/g, ' ').trim()),
}))
console.log('保存后:', JSON.stringify(saved, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/qc-bh-qty-ratio-20261203/round-05-saved.png' })
