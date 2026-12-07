const task = await taskSpace('qc-bh-note-20261204')
const page = task.page('p1')
const btn = await page.evaluate(() => {
  const cands = [...document.querySelectorAll('button')].filter((b) => (b.innerText || '').trim() === '保存')
  if (!cands.length) return 'no 保存 button'
  cands[cands.length - 1].click()
  return 'clicked 保存 (' + cands.length + ' candidates)'
})
console.log(btn)
await page.waitForTimeout(5000)
const state = await page.evaluate(() => ({
  msgs: [...document.querySelectorAll('.el-message')].map((m) => (m.innerText || '').trim()),
  free: (document.querySelector('.q-free-note textarea') || {}).value,
  status: [...document.querySelectorAll('.el-tag, .q-status, [class*="status"]')].map((e) => (e.innerText || '').trim()).filter(Boolean).slice(0, 6),
}))
console.log(JSON.stringify(state, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/qc-bh-note-20261204/round-06-saved.png' })
