// round-14: 打开草稿 TCI-2026-12-0001 → 提交审批 → 验「编制」是否落手填申请人
const task = await taskSpace('qc-tcin-paper-20261203')
const page = task.page('p1')
const shot = (name) => `C:/Users/Lenovo/ego/qc-tcin-paper-20261203/${name}`
const sleep = (ms) => page.waitForTimeout(ms)

await page.goto('http://localhost:5173/#/panelx/list/QC_TC_IN', { timeout: 45000 })
await sleep(10000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await sleep(400)
} catch (e) { console.log('restore skip: ' + e.message) }

// 1) 点列表里那一行(文字以单号开头的最深元素)
console.log('LIST STATE:', JSON.stringify(await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  return {
    rows: [...document.querySelectorAll('*')].filter((e) => /^TCI-2026-12-0001/.test(txt(e))).map((e) => ({ tag: e.tagName, cls: String(e.className).slice(0, 40) })).slice(-3),
    body: txt(document.body).slice(0, 220),
  }
})))

console.log('ROW CLICK:', await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  const hits = [...document.querySelectorAll('*')].filter((e) => /^TCI-2026-12-0001/.test(txt(e)))
  const el = hits[hits.length - 1]
  if (!el) return 'no row'
  const target = el.querySelector('td, .cell') || el
  for (const t of ['mousedown', 'mouseup', 'click']) target.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window, detail: 1 }))
  return 'clicked ' + target.tagName + '.' + String(target.className).slice(0, 30)
}))
await sleep(8000)
console.log('OPENED:', JSON.stringify(await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  const sheet = document.querySelector('.approval-sheet')
  return {
    sheetHead: sheet ? txt(sheet).slice(0, 60) : '',
    sideBtns: [...document.querySelectorAll('.as-side-btn')].map(txt),
    ratio: txt([...document.querySelectorAll('.q-pair')].find((p) => txt(p.querySelector('.q-label')) === '不合格品比例')),
    applicant: txt(document.querySelector('.q-signline')),
    signRow: txt(document.querySelector('.q-signrow')),
  }
})))

// 2) 提交审批
console.log('SUBMIT:', await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, '').trim() : '')
  const btn = [...document.querySelectorAll('.as-side-btn')].find((d) => txt(d) === '提交审批')
  if (!btn) return 'no 提交审批: ' + [...document.querySelectorAll('.as-side-btn')].map(txt).join('|')
  btn.click()
  return 'clicked'
}))
await sleep(4000)
console.log('DIALOG:', JSON.stringify(await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  return {
    dialogs: [...document.querySelectorAll('.el-dialog, .el-message-box')].map((d) => txt(d).slice(0, 180)),
    btns: [...document.querySelectorAll('.el-dialog button, .el-message-box button')].map(txt),
  }
})))
const confirm = await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, '').trim() : '')
  const dlg = document.querySelector('.el-dialog, .el-message-box')
  if (!dlg) return 'no dialog'
  const ta = dlg.querySelector('textarea')
  if (ta) {
    const s = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set
    s.call(ta, '自动化验证:提交审批')
    ta.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const ok = [...dlg.querySelectorAll('button')].find((b) => /确定|确 定|提交|保存/.test(txt(b)))
  if (!ok) return 'no ok'
  ok.click()
  return 'ok'
})
console.log('CONFIRM:', confirm)
await sleep(9000)
console.log('AFTER SUBMIT:', JSON.stringify(await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  return {
    msgs: [...document.querySelectorAll('.el-message__content, .el-notification__content')].map(txt),
    sideBtns: [...document.querySelectorAll('.as-side-btn')].map(txt),
    signRow: txt(document.querySelector('.q-signrow')),
    status: txt(document.querySelector('.as-side-status, .as-side')),
  }
})))
await page.screenshot({ path: shot('round-14-submitted.png') })
console.log('DONE')
