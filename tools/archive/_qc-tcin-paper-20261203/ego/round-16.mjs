// round-16: 打开草稿 TCI-2026-12-0001 → 提交审批(验「编制」= 手填申请人)
const task = await taskSpace('qc-tcin-paper-20261203')
const page = task.page('p1')
const shot = (name) => `C:/Users/Lenovo/ego/qc-tcin-paper-20261203/${name}`
const sleep = (ms) => page.waitForTimeout(ms)

await page.goto('http://localhost:5173/#/panelx/list/QC_TC_IN?docNo=TCI-2026-12-0001', { timeout: 45000 })
await sleep(12000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await sleep(500)
} catch (e) { console.log('restore skip: ' + e.message) }

const state = await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  const sheet = document.querySelector('.approval-sheet')
  const cellOf = (label) => {
    const pair = [...document.querySelectorAll('.q-pair')].find((p) => txt(p.querySelector('.q-label')) === label)
    return pair ? pair.querySelector('.q-value') : null
  }
  return {
    sheetHead: sheet ? txt(sheet).slice(0, 70) : '',
    sideBtns: [...document.querySelectorAll('.as-side-btn')].map(txt),
    ratio: txt(cellOf('不合格品比例')),
    applicantRow: txt(document.querySelector('.q-signline')),
    signRow: txt(document.querySelector('.q-signrow')),
    bodyErr: /页面脚本异常/.test(document.body.innerText),
  }
})
console.log('STATE:', JSON.stringify(state, null, 1))
await page.screenshot({ path: shot('round-16-before-submit.png') })

// 提交审批
const sub = await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, '').trim() : '')
  const btn = [...document.querySelectorAll('.as-side-btn')].find((d) => txt(d) === '提交审批')
  if (!btn) return 'no 提交审批'
  btn.click()
  return 'clicked'
})
console.log('SUBMIT:', sub)
await sleep(4000)
const dlg = await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  return {
    dialogs: [...document.querySelectorAll('.el-dialog, .el-message-box')].map((d) => txt(d).slice(0, 200)),
    btns: [...document.querySelectorAll('.el-dialog button, .el-message-box button')].map(txt),
  }
})
console.log('DIALOG:', JSON.stringify(dlg))
const ok = await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, '').trim() : '')
  const dlgEl = document.querySelector('.el-dialog, .el-message-box')
  if (!dlgEl) return 'no dialog'
  const ta = dlgEl.querySelector('textarea')
  if (ta) {
    const s = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set
    s.call(ta, '自动化验证:提交审批')
    ta.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const btn = [...dlgEl.querySelectorAll('button')].find((b) => /确定|确 定|提交|保存/.test(txt(b)))
  if (!btn) return 'no ok'
  btn.click()
  return 'ok'
})
console.log('CONFIRM:', ok)
await sleep(9000)
console.log('AFTER:', JSON.stringify(await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  return {
    msgs: [...document.querySelectorAll('.el-message__content, .el-notification__content')].map(txt),
    dialogs: [...document.querySelectorAll('.el-dialog, .el-message-box')].map((d) => txt(d).slice(0, 160)),
    signRow: txt(document.querySelector('.q-signrow')),
    sideBtns: [...document.querySelectorAll('.as-side-btn')].map(txt),
  }
})))
await page.screenshot({ path: shot('round-16b-after-submit.png') })
console.log('DONE')
