// round-21: TCI-2026-12-0003 —— 手填申请人 → 保存 → 提交审批(验编制=申请人)
const task = await taskSpace('qc-tcin-paper-20261203')
const page = task.page('p1')
const shot = (name) => `C:/Users/Lenovo/ego/qc-tcin-paper-20261203/${name}`
const sleep = (ms) => page.waitForTimeout(ms)

await page.goto('http://localhost:5173/#/panelx/list/QC_TC_IN?docNo=TCI-2026-12-0003', { timeout: 45000 })
await sleep(12000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await sleep(500)
} catch (e) { console.log('restore skip: ' + e.message) }

const filled = await page.evaluate(async () => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  const cellOf = (label) => {
    const pair = [...document.querySelectorAll('.q-pair')].find((p) => txt(p.querySelector('.q-label')) === label)
    return pair ? pair.querySelector('.q-value') : null
  }
  const setVal = (el, v) => {
    if (!el) return false
    const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype
    const s = Object.getOwnPropertyDescriptor(proto, 'value').set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
    return true
  }
  const out = { applicantBefore: null, applicantAfter: null }
  const sign = document.querySelector('.q-signline .q-sign-val input')
  out.applicantBefore = sign ? sign.value : '(none)'
  setVal(cellOf('产品名称').querySelector('input'), '测试料B')
  setVal(cellOf('总数量').querySelector('input'), '1000kg')
  setVal(cellOf('不合格品数量').querySelector('input'), '250')
  await new Promise((r) => setTimeout(r, 700))
  out.ratio = txt(cellOf('不合格品比例'))
  setVal(sign, '测试申请人乙')
  await new Promise((r) => setTimeout(r, 400))
  out.applicantAfter = sign ? sign.value : '(none)'
  return out
})
console.log('FILLED:', JSON.stringify(filled))

console.log('SAVE:', await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, '').trim() : '')
  const btn = [...document.querySelectorAll('.as-side-btn')].find((d) => txt(d) === '保存')
  if (!btn) return 'no 保存'
  btn.click()
  return 'clicked'
}))
await sleep(6000)
console.log('SAVED:', JSON.stringify(await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  return { msgs: [...document.querySelectorAll('.el-message__content')].map(txt), applicant: txt(document.querySelector('.q-signline')) }
})))
await page.screenshot({ path: shot('round-21-applicant-filled.png') })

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
  if (!ok) return 'no ok'
  ok.click()
  return 'ok'
}))
await sleep(9000)
console.log('AFTER:', JSON.stringify(await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  return {
    dialogs: [...document.querySelectorAll('.el-dialog, .el-message-box')].map((d) => txt(d).slice(0, 140)),
    signRow: txt(document.querySelector('.q-signrow')),
    applicant: txt(document.querySelector('.q-signline')),
  }
})))
await page.screenshot({ path: shot('round-21b-submitted.png') })
console.log('DONE')
