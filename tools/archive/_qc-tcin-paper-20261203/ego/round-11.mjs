// round-11: 草稿「提交审批」→ 验「编制」是否带入手填的申请人
const task = await taskSpace('qc-tcin-paper-20261203')
const page = task.page('p1')
const shot = (name) => `C:/Users/Lenovo/ego/qc-tcin-paper-20261203/${name}`
const sleep = (ms) => page.waitForTimeout(ms)

await page.goto('http://localhost:5173/#/panelx/list/QC_TC_IN?docNo=TCI-2026-12-0001', { timeout: 40000 })
await sleep(9000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await sleep(400)
} catch (e) { console.log('restore skip: ' + e.message) }

console.log('BEFORE:', JSON.stringify(await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  return {
    railBtns: [...document.querySelectorAll('.as-side-btn')].map(txt),
    signRow: txt(document.querySelector('.q-signrow')),
    applicant: txt(document.querySelector('.q-signline')),
  }
})))

console.log('SUBMIT:', await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, '').trim() : '')
  const btn = [...document.querySelectorAll('.as-side-btn')].find((d) => txt(d) === '提交审批')
  if (!btn) return 'no 提交审批: ' + [...document.querySelectorAll('.as-side-btn')].map(txt).join('|')
  btn.click()
  return 'clicked'
}))
await sleep(3500)
console.log('DIALOG:', JSON.stringify(await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  return {
    dialogs: [...document.querySelectorAll('.el-dialog, .el-message-box')].map((d) => txt(d).slice(0, 200)),
    btns: [...document.querySelectorAll('.el-dialog button, .el-message-box button')].map(txt),
  }
})))

// 对话框:有备注框就填,再点「确定」
const confirmed = await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, '').trim() : '')
  const dlg = document.querySelector('.el-dialog, .el-message-box')
  if (!dlg) return 'no dialog'
  const ta = dlg.querySelector('textarea')
  if (ta) {
    const s = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set
    s.call(ta, '自动化验证:提交审批')
    ta.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const ok = [...dlg.querySelectorAll('button')].find((b) => /确定|确 定|提交/.test(txt(b)))
  if (!ok) return 'no ok button'
  ok.click()
  return 'ok clicked'
})
console.log('CONFIRM:', confirmed)
await sleep(7000)
console.log('AFTER SUBMIT:', JSON.stringify(await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  return {
    msgs: [...document.querySelectorAll('.el-message__content, .el-notification__content')].map(txt),
    dialogs: [...document.querySelectorAll('.el-dialog, .el-message-box')].map((d) => txt(d).slice(0, 160)),
    signRow: txt(document.querySelector('.q-signrow')),
    railBtns: [...document.querySelectorAll('.as-side-btn')].map(txt),
    status: txt(document.querySelector('.as-side-head, .approval-side')),
  }
})))
await page.screenshot({ path: shot('round-11-submitted.png') })
console.log('DONE')
