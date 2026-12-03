// round-08: ① 重存制程单让新后端算比例(应为 12%);
//           ② 绕过界面直接打 /api/px/callButton,验证后端也拦「不合格品数量 > 生产量」
const task = await taskSpace('qc-bh-qty-ratio-20261203')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/QC_BHC', { timeout: 30000 })
await page.waitForTimeout(3500)

// 选中本轮造的那张草稿(单据编号 BHC-2026-12-0004)
const rail = await page.evaluate(() => [...document.querySelectorAll('*')]
  .filter((el) => el.children.length === 0 && (el.textContent || '').trim() === 'BHC-2026-12-0004')
  .map((el) => ({ tag: el.tagName, cls: el.className })))
console.log('rail 命中:', JSON.stringify(rail))
await page.click('text="BHC-2026-12-0004"', { label: '选中制程草稿' })
await page.waitForTimeout(2000)
const before = await page.evaluate(() => ({
  prod: ([...document.querySelectorAll('.as-table .q-pair')]
    .find((n) => (n.querySelector('.q-label')?.textContent || '').trim() === '生产量')
    ?.querySelector('input')?.value) ?? null,
  ng: ([...document.querySelectorAll('.as-table .q-pair')]
    .find((n) => (n.querySelector('.q-label')?.textContent || '').trim() === '不合格品数量')
    ?.querySelector('input')?.value) ?? null,
  ratio: ([...document.querySelectorAll('.as-table .q-pair')]
    .find((n) => (n.querySelector('.q-label')?.textContent || '').trim() === '不合格品比例')
    ?.querySelector('.q-value')?.textContent || '').trim(),
}))
console.log('重存前:', JSON.stringify(before))
await page.click('text="保存"', { label: '重存让后端算比例' })
await page.waitForTimeout(2500)
const after = await page.evaluate(() => ({
  messages: [...document.querySelectorAll('.el-message')].map((m) => m.textContent.trim()),
  ratio: ([...document.querySelectorAll('.as-table .q-pair')]
    .find((n) => (n.querySelector('.q-label')?.textContent || '').trim() === '不合格品比例')
    ?.querySelector('.q-value')?.textContent || '').trim(),
}))
console.log('重存后:', JSON.stringify(after))

// ② 绕界面直调后端:不合格品数量 999 > 生产量 100,应被后端拒
const api = await page.evaluate(async () => {
  const token = localStorage.getItem('mes_token')
  const res = await fetch('/api/px/callButton', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      panelCode: 'QC_BHC',
      buttonName: '保存',
      formData: { 编号: 'BHC-2026-12-0004', 生产量: 100, 不合格品数量: 999 },
    }),
  })
  const text = await res.text()
  return { status: res.status, body: text.slice(0, 400) }
})
console.log('后端直调结果:', JSON.stringify(api, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/qc-bh-qty-ratio-20261203/round-08-bhc-resave.png' })
