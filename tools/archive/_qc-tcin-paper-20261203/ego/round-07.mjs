// round-07: 用 ?docNo= 直接定位一张单 → 右栏「新增」建草稿 → 填数验证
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

console.log('OPEN BY DOCNO:', JSON.stringify(await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  const sheet = document.querySelector('.approval-sheet')
  return {
    hash: location.hash,
    hasSheet: !!sheet,
    sheetHead: sheet ? txt(sheet).slice(0, 120) : '',
    railBtns: [...document.querySelectorAll('[class*="rail"] button, [class*="op"] button, .side-actions button, .doc-ops button')].map(txt),
    allBtnTexts: [...new Set([...document.querySelectorAll('button')].map((b) => txt(b).replace(/\s+/g, '')))].filter((t) => t && t.length < 8).slice(0, 40),
  }
})))

// 点「新增」
const clickNew = await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, '').trim() : '')
  const b = [...document.querySelectorAll('button')].find((x) => txt(x) === '新增')
  if (!b) return 'no 新增'
  b.click()
  return 'ok'
})
console.log('CLICK NEW:', clickNew)
await sleep(5000)

const setRes = await page.evaluate(async () => {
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
  const out = { labels: [...document.querySelectorAll('.q-label, .q-dept-name, .q-section-title')].map(txt) }
  const totalCell = cellOf('总数量'); const badCell = cellOf('不合格品数量')
  out.cellsFound = { total: !!totalCell, bad: !!badCell }
  if (!totalCell || !badCell) return out
  setVal(totalCell.querySelector('input'), '2000kg')
  await new Promise((r) => setTimeout(r, 500))
  setVal(badCell.querySelector('input'), '500')
  await new Promise((r) => setTimeout(r, 900))
  out.ratioA = txt(cellOf('不合格品比例'))
  setVal(totalCell.querySelector('input'), '1000kg')
  await new Promise((r) => setTimeout(r, 900))
  out.ratioB = txt(cellOf('不合格品比例'))
  const sign = document.querySelector('.q-signline .q-sign-val input')
  out.applicantBefore = sign ? sign.value : '(none)'
  out.applicantRO = sign ? (sign.readOnly || sign.disabled) : null
  setVal(sign, '测试申请人甲')
  await new Promise((r) => setTimeout(r, 400))
  out.applicantAfter = sign ? sign.value : '(none)'
  out.signRowText = txt(document.querySelector('.q-signline'))
  return out
})
console.log('SET:', JSON.stringify(setRes, null, 1))
await page.screenshot({ path: shot('round-07-draft-top.png') })
console.log('DONE')
