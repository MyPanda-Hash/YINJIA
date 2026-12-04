const task = await taskSpace('qc-bh-note-20261204')
const page = task.page('p1')
const clicked = await page.evaluate(() => {
  const el = [...document.querySelectorAll('.as-side-btn')].find((e) => (e.innerText || '').trim() === '保存')
  if (!el) return 'no .as-side-btn 保存'
  el.click()
  return 'clicked'
})
console.log(clicked)
await page.waitForTimeout(5000)
const state = await page.evaluate(() => ({
  msgs: [...document.querySelectorAll('.el-message, .el-notification')].map((m) => (m.innerText || '').trim()),
  free: (document.querySelector('.q-free-note textarea') || {}).value,
  sticky: (document.querySelector('.as-side-status, .q-status-tag, .el-tag') || {}).innerText,
  dirtyBadge: [...document.querySelectorAll('*')].filter((e) => e.children.length === 0 && /未保存|已保存/.test(e.innerText || '')).map((e) => e.innerText.trim()).slice(0, 5),
}))
console.log(JSON.stringify(state, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/qc-bh-note-20261204/round-09-saved.png' })
