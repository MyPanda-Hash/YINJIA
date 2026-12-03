// round-07: 不合格品处理单(成品) QC_BHCP —— 同口径验证:
//   生产量=50 / 不合格品数量=5 → 比例 10%;改成 80 → 描红 + 保存被拦;改回 5 → 保存成功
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
  await page.waitForTimeout(450)
}

await page.goto('http://localhost:5173/#/panelx/list/QC_BHCP', { timeout: 30000 })
await page.waitForTimeout(3500)
const panel = await page.evaluate(() => ({
  hash: location.hash,
  title: document.title,
  head: (document.querySelector('.approval-layout')?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 160),
}))
console.log('打开成品单:', JSON.stringify(panel))
await page.click('text=新增', { label: '新增成品草稿' })
await page.waitForTimeout(2500)
await fillCell('生产量', 50)
await fillCell('不合格品数量', 5)
const ok = await page.evaluate(() => {
  const q = (lb) => {
    const p = [...document.querySelectorAll('.as-table .q-pair')]
      .find((n) => (n.querySelector('.q-label')?.textContent || '').trim() === lb)
    return (p?.querySelector('.q-value')?.textContent || '').trim()
  }
  return { ratio: q('不合格品比例') }
})
console.log('成品单合规比例:', JSON.stringify(ok))
await page.screenshot({ path: 'C:/Users/vigna/ego/qc-bh-qty-ratio-20261203/round-07-bhcp-ratio.png' })

await fillCell('不合格品数量', 80)
const bad = await page.evaluate(() => {
  const p = [...document.querySelectorAll('.as-table .q-pair')]
    .find((n) => (n.querySelector('.q-label')?.textContent || '').trim() === '不合格品数量')
  const ratio = [...document.querySelectorAll('.as-table .q-pair')]
    .find((n) => (n.querySelector('.q-label')?.textContent || '').trim() === '不合格品比例')
  return {
    badClass: p?.querySelector('.as-cell-input')?.className || '',
    boxShadow: getComputedStyle(p.querySelector('.el-input__wrapper')).boxShadow,
    ratio: (ratio?.querySelector('.q-value')?.textContent || '').trim(),
    messages: [...document.querySelectorAll('.el-message')].map((m) => m.textContent.trim()),
  }
})
console.log('成品单超限:', JSON.stringify(bad, null, 2))
await page.click('text="保存"', { label: '点保存' })
await page.waitForTimeout(1500)
const blocked = await page.evaluate(() => ({
  messages: [...document.querySelectorAll('.el-message')].map((m) => m.textContent.trim()),
}))
console.log('成品单保存被拦:', JSON.stringify(blocked))
await page.screenshot({ path: 'C:/Users/vigna/ego/qc-bh-qty-ratio-20261203/round-07-bhcp-blocked.png' })

await fillCell('不合格品数量', 5)
await page.click('text="保存"', { label: '合规后保存' })
await page.waitForTimeout(2500)
const saved = await page.evaluate(() => ({
  messages: [...document.querySelectorAll('.el-message')].map((m) => m.textContent.trim()),
  ratio: ([...document.querySelectorAll('.as-table .q-pair')]
    .find((n) => (n.querySelector('.q-label')?.textContent || '').trim() === '不合格品比例')
    ?.querySelector('.q-value')?.textContent || '').trim(),
}))
console.log('成品单合规保存:', JSON.stringify(saved))
await page.screenshot({ path: 'C:/Users/vigna/ego/qc-bh-qty-ratio-20261203/round-07-bhcp-saved.png' })
