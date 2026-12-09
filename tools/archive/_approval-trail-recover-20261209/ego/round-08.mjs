const task = await taskSpace('yinjia-prod-approval-fix-20261209')
const page = task.page('p1')
await page.waitForTimeout(300)

const info = await page.evaluate(() => {
  const hits = [...document.querySelectorAll('*')].filter((el) => el.children.length === 0 && (el.textContent || '').trim() === '审批情况')
  return hits.map((el) => ({ tag: el.tagName, cls: el.className, parentTag: el.parentElement && el.parentElement.tagName, parentCls: el.parentElement && el.parentElement.className }))
})
console.log('hits=' + JSON.stringify(info))

const clicked = await page.evaluate(() => {
  const el = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && (e.textContent || '').trim() === '审批情况')
  if (!el) return false
  const target = el.closest('button, a, .side-act, .act, li, div')
  ;(target || el).click()
  return true
})
console.log('clicked=' + clicked)
await page.waitForTimeout(4500)
console.log(JSON.stringify(await page.evaluate(() => {
  const vis = [...document.querySelectorAll('.el-dialog, .el-drawer')].map((d) => (d.innerText || '').replace(/\s+/g, ' ').slice(0, 300)).filter(Boolean)
  const msgs = [...document.querySelectorAll('.el-message, .el-notification, .el-message-box__message')].map((d) => (d.innerText || '').replace(/\s+/g, ' ').slice(0, 200))
  return { dialogs: vis, messages: msgs }
}), null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/yinjia-prod-approval-fix-20261209/round-08.png' })
