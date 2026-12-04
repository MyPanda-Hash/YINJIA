// round-20: 再建一张草稿 → 手填「申请人=测试申请人乙」→ 提交审批(验编制取申请人)
const task = await taskSpace('qc-tcin-paper-20261203')
const page = task.page('p1')
const shot = (name) => `C:/Users/Lenovo/ego/qc-tcin-paper-20261203/${name}`
const sleep = (ms) => page.waitForTimeout(ms)

await page.goto('http://localhost:5173/#/panelx/list/QC_TC_IN?docNo=TCI-2026-12-0002', { timeout: 45000 })
await sleep(11000)

console.log('NEW:', await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, '').trim() : '')
  const btn = [...document.querySelectorAll('.as-side-btn')].find((d) => txt(d) === '新增')
  if (!btn) return 'no 新增'
  btn.click()
  return 'clicked'
}))
await sleep(5000)
console.log('NEW DRAFT CREATED:', JSON.stringify(await page.evaluate(() => ({
  rail: [...document.querySelectorAll('.as-side-btn')].map((d) => (d.innerText || '').trim()).slice(0, 6),
}))))
console.log('DONE-STEP1')
