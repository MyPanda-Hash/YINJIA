// round-10: 打开刚建的空白草稿 TCI-2026-12-0001 → 填数(比例自动) → 申请人手填 → 保存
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
  out.head = txt(sheet).slice(0, 100)
  out.ratioInit = txt(cellOf('不合格品比例'))
  const sign = document.querySelector('.q-signline .q-sign-val input')
  out.applicantInit = sign ? { v: sign.value, ro: sign.readOnly || sign.disabled } : null
  out.signRow = txt(document.querySelector('.q-signline'))
  if (cellOf('总数量')) {
    setVal(cellOf('总数量').querySelector('input'), '2000kg')
    await new Promise((r) => setTimeout(r, 400))
    setVal(cellOf('不合格品数量').querySelector('input'), '500')
    await new Promise((r) => setTimeout(r, 900))
    out.ratioA = txt(cellOf('不合格品比例'))
    setVal(cellOf('总数量').querySelector('input'), '1000kg')
    await new Promise((r) => setTimeout(r, 900))
    out.ratioB = txt(cellOf('不合格品比例'))
    setVal(cellOf('产品名称').querySelector('input'), '测试料A')
    setVal(sign, '测试申请人甲')
    await new Promise((r) => setTimeout(r, 500))
    out.applicantAfter = sign ? sign.value : '(gone)'
    out.totalAfter = cellOf('总数量').querySelector('input').value
    out.badAfter = cellOf('不合格品数量').querySelector('input').value
  } else {
    out.err = 'no 总数量 cell'
  }
  return out
})
console.log('DRAFT:', JSON.stringify(res, null, 1))
await page.screenshot({ path: shot('round-10-draft.png') })

console.log('SAVE:', await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, '').trim() : '')
  const btn = [...document.querySelectorAll('.as-side-btn')].find((d) => txt(d) === '保存')
  if (!btn) return 'no 保存: ' + [...document.querySelectorAll('.as-side-btn')].map(txt).join('|')
  btn.click()
  return 'clicked'
}))
await sleep(7000)
console.log('AFTER SAVE:', JSON.stringify(await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  const sheet = document.querySelector('.approval-sheet')
  const cellOf = (label) => {
    const pair = [...document.querySelectorAll('.q-pair')].find((p) => txt(p.querySelector('.q-label')) === label)
    return pair ? pair.querySelector('.q-value') : null
  }
  return {
    msgs: [...document.querySelectorAll('.el-message__content, .el-notification__content')].map(txt),
    docno: [...document.querySelectorAll('input')].map((i) => i.value).filter((v) => /^TCI-/.test(v)),
    head: txt(sheet).slice(0, 90),
    ratio: txt(cellOf('不合格品比例')),
    applicant: txt(document.querySelector('.q-signline')),
  }
})))
await page.screenshot({ path: shot('round-10b-saved.png') })
console.log('DONE')
