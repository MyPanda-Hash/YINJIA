// round-19: 草稿 TCI-2026-12-0002 —— 申请人应为空(不预填)、可手填;先留空提交审批验「编制=提交人」
const task = await taskSpace('qc-tcin-paper-20261203')
const page = task.page('p1')
const shot = (name) => `C:/Users/Lenovo/ego/qc-tcin-paper-20261203/${name}`
const sleep = (ms) => page.waitForTimeout(ms)

await page.goto('http://localhost:5173/#/panelx/list/QC_TC_IN?docNo=TCI-2026-12-0002', { timeout: 45000 })
await sleep(12000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await sleep(500)
} catch (e) { console.log('restore skip: ' + e.message) }

const st = await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  const input = document.querySelector('.q-signline .q-sign-val input')
  return {
    rail: [...document.querySelectorAll('.as-side-btn')].map(txt),
    signRowText: txt(document.querySelector('.q-signline')),
    applicantValue: input ? input.value : '(没有输入框)',
    applicantReadOnly: input ? (input.readOnly || input.disabled) : null,
    applicantPlaceholder: input ? input.placeholder : '',
    ratio: txt([...document.querySelectorAll('.q-pair')].find((p) => txt(p.querySelector('.q-label')) === '不合格品比例')),
  }
})
console.log('DRAFT STATE:', JSON.stringify(st, null, 1))
await page.screenshot({ path: shot('round-19-applicant-empty.png') })

// 留空直接提交审批
console.log('SUBMIT:', await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, '').trim() : '')
  const btn = [...document.querySelectorAll('.as-side-btn')].find((d) => txt(d) === '提交审批')
  if (!btn) return 'no 提交审批'
  btn.click()
  return 'clicked'
}))
await sleep(3500)
console.log('CONFIRM:', await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, '').trim() : '')
  const dlg = document.querySelector('.el-dialog, .el-message-box')
  if (!dlg) return 'no dialog'
  const ok = [...dlg.querySelectorAll('button')].find((b) => /确认提交审批|确定/.test(txt(b)))
  if (!ok) return 'no ok: ' + [...dlg.querySelectorAll('button')].map(txt).join('|')
  ok.click()
  return 'ok'
}))
await sleep(9000)
console.log('AFTER:', JSON.stringify(await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  return {
    dialogs: [...document.querySelectorAll('.el-dialog, .el-message-box')].map((d) => txt(d).slice(0, 160)),
    msgs: [...document.querySelectorAll('.el-message__content')].map(txt),
    signRow: txt(document.querySelector('.q-signrow')),
    applicant: txt(document.querySelector('.q-signline')),
    rail: [...document.querySelectorAll('.as-side-btn')].map(txt),
  }
})))
await page.screenshot({ path: shot('round-19b-submitted-empty.png') })
console.log('DONE')
