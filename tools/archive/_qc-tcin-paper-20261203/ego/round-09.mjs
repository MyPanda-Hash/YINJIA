// round-09: 右栏「新增」(div.as-side-btn) → 草稿上验 申请人可填 / 比例自动 → 保存
const task = await taskSpace('qc-tcin-paper-20261203')
const page = task.page('p1')
const shot = (name) => `C:/Users/Lenovo/ego/qc-tcin-paper-20261203/${name}`
const sleep = (ms) => page.waitForTimeout(ms)

await page.goto('http://localhost:5173/#/panelx/list/QC_TC_IN?docNo=TCI-2026-11-0006', { timeout: 40000 })
await sleep(9000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await sleep(400)
} catch (e) { console.log('restore skip: ' + e.message) }

// 1) 点右栏「新增」
console.log('NEW:', await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, '').trim() : '')
  const btn = [...document.querySelectorAll('.as-side-btn')].find((d) => txt(d) === '新增')
  if (!btn) return 'no as-side-btn 新增'
  btn.click()
  return 'clicked'
}))
await sleep(5000)

// 2) 草稿态:申请人预填? 比例占位? 然后填数量看自动比例
const res = await page.evaluate(async () => {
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
  const out = {}
  const sheet = document.querySelector('.approval-sheet')
  out.editable = !!sheet && !!sheet.querySelector('.q-value input, .q-value textarea, .q-signline input')
  const ratioCell = cellOf('不合格品比例')
  out.ratioInit = txt(ratioCell)
  out.ratioHtml = ratioCell ? ratioCell.innerHTML.slice(0, 120) : ''
  const sign = document.querySelector('.q-signline .q-sign-val input')
  out.applicantInit = sign ? { v: sign.value, ro: sign.readOnly || sign.disabled } : null
  // 填数量
  setVal(cellOf('总数量').querySelector('input'), '2000kg')
  await new Promise((r) => setTimeout(r, 400))
  setVal(cellOf('不合格品数量').querySelector('input'), '500')
  await new Promise((r) => setTimeout(r, 900))
  out.ratioA = txt(cellOf('不合格品比例'))   // 期望 25%
  setVal(cellOf('总数量').querySelector('input'), '1000kg')
  await new Promise((r) => setTimeout(r, 900))
  out.ratioB = txt(cellOf('不合格品比例'))   // 期望 50%
  // 申请人改成一个"别人"的名字
  setVal(sign, '测试申请人甲')
  await new Promise((r) => setTimeout(r, 400))
  out.applicantAfter = sign ? sign.value : '(gone)'
  out.docNoInput = [...document.querySelectorAll('.q-docno-input, .as-docno input, .as-info input')].map((i) => i.value).slice(0, 4)
  out.headTextTop = txt(sheet).slice(0, 80)
  return out
})
console.log('DRAFT:', JSON.stringify(res, null, 1))
await page.screenshot({ path: shot('round-09-draft-filled.png') })

// 3) 保存
console.log('SAVE:', await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, '').trim() : '')
  const btn = [...document.querySelectorAll('.as-side-btn')].find((d) => txt(d) === '保存')
  if (!btn) return 'no 保存'
  btn.click()
  return 'clicked'
}))
await sleep(6000)
console.log('AFTER SAVE:', JSON.stringify(await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  return {
    msg: [...document.querySelectorAll('.el-message, .el-message__content, .el-notification__content')].map(txt),
    docno: [...document.querySelectorAll('.q-docno-input, .as-docno-input input, .as-docno input')].map((i) => i.value),
    sheetHead: txt(document.querySelector('.approval-sheet')).slice(0, 90),
  }
})))
await page.screenshot({ path: shot('round-09b-saved.png') })
console.log('DONE')
