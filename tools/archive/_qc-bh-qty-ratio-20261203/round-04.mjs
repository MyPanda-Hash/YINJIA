// round-04: 数量仍超限(120 > 100)时点「保存」→ 应被前端拦下,不落库
const task = await taskSpace('qc-bh-qty-ratio-20261203')
const page = task.page('p1')
const before = await page.evaluate(() => ([...document.querySelectorAll('.as-table .q-pair')]
  .find((n) => (n.querySelector('.q-label')?.textContent || '').trim() === '不合格品数量')
  ?.querySelector('input')?.value) ?? null)
console.log('点保存前 不合格品数量 =', before)
await page.click('text="保存"', { label: '点保存' })
await page.waitForTimeout(1500)
const after = await page.evaluate(() => ({
  messages: [...document.querySelectorAll('.el-message')].map((m) => m.textContent.trim()),
  status: (document.querySelector('.as-status, .status-chip, .doc-status')?.textContent || '').trim(),
  ng: ([...document.querySelectorAll('.as-table .q-pair')]
    .find((n) => (n.querySelector('.q-label')?.textContent || '').trim() === '不合格品数量')
    ?.querySelector('input')?.value) ?? null,
}))
console.log('点保存后:', JSON.stringify(after, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/qc-bh-qty-ratio-20261203/round-04-save-blocked.png' })
