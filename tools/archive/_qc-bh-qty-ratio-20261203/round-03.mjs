// round-03: 不合格品数量 120 > 生产量 100 → 输入框描红 + 失焦提示;点「保存」应被拦下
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
  await page.waitForTimeout(500)
}

await fillCell('不合格品数量', 120)
const afterType = await page.evaluate(() => {
  const p = [...document.querySelectorAll('.as-table .q-pair')]
    .find((n) => (n.querySelector('.q-label')?.textContent || '').trim() === '不合格品数量')
  const input = p?.querySelector('input')
  const wrap = p?.querySelector('.el-input__wrapper')
  const ratio = [...document.querySelectorAll('.as-table .q-pair')]
    .find((n) => (n.querySelector('.q-label')?.textContent || '').trim() === '不合格品比例')
  return {
    ngValue: input?.value,
    inputClass: p?.querySelector('.as-cell-input')?.className || '',
    boxShadow: wrap ? getComputedStyle(wrap).boxShadow : '',
    title: p?.querySelector('.as-cell-input')?.getAttribute('title') || '',
    ratioText: (ratio?.querySelector('.q-value')?.textContent || '').trim(),
    messages: [...document.querySelectorAll('.el-message')].map((m) => m.textContent.trim()),
  }
})
console.log('输入超限后:', JSON.stringify(afterType, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/qc-bh-qty-ratio-20261203/round-03-over-marker.png' })

// 点「保存」:应被前端拦下,弹提示、不落库
await page.click("text=保存", { label: '点保存' })
await page.waitForTimeout(1200)
const afterSave = await page.evaluate(() => ({
  messages: [...document.querySelectorAll('.el-message')].map((m) => m.textContent.trim()),
  ngValue: ([...document.querySelectorAll('.as-table .q-pair')]
    .find((n) => (n.querySelector('.q-label')?.textContent || '').trim() === '不合格品数量')
    ?.querySelector('input')?.value) ?? null,
}))
console.log('点保存后:', JSON.stringify(afterSave, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/qc-bh-qty-ratio-20261203/round-03-save-blocked.png' })
