// round-05: 新增一张草稿 → 验「申请人可手填」「比例按不合格品数量自动算」
const task = await taskSpace('qc-tcin-paper-20261203')
const page = task.page('p1')
const shot = (name) => `C:/Users/Lenovo/ego/qc-tcin-paper-20261203/${name}`
const sleep = (ms) => page.waitForTimeout(ms)

await page.goto('http://localhost:5173/#/panelx/list/QC_TC_IN', { timeout: 40000 })
await sleep(6000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await sleep(400)
} catch (e) { console.log('restore skip: ' + e.message) }

// 右栏「新增」
const clicked = await page.evaluate(() => {
  const btns = [...document.querySelectorAll('button')]
  const b = btns.find((x) => (x.textContent || '').replace(/\s+/g, '') === '新增')
  if (!b) return 'no 新增 button: ' + btns.map((x) => (x.textContent || '').replace(/\s+/g, '')).slice(0, 20).join('|')
  b.click()
  return 'clicked'
})
console.log('NEW:', clicked)
await sleep(5000)

// 写值 + 读比例
const setRes = await page.evaluate(async () => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  const cellOf = (label) => {
    const pair = [...document.querySelectorAll('.q-pair')].find((p) => txt(p.querySelector('.q-label')) === label)
    return pair ? pair.querySelector('.q-value') : null
  }
  const setVal = (el, v) => {
    const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype
    const s = Object.getOwnPropertyDescriptor(proto, 'value').set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
    el.dispatchEvent(new Event('blur', { bubbles: true }))
  }
  const out = { steps: [] }
  // 总数量 / 不合格品数量
  const totalCell = cellOf('总数量')
  const badCell = cellOf('不合格品数量')
  if (!totalCell || !badCell) return { err: 'cells not found', labels: [...document.querySelectorAll('.q-label')].map(txt) }
  setVal(totalCell.querySelector('input'), '2000kg')
  out.steps.push('total=2000kg')
  await new Promise((r) => setTimeout(r, 400))
  setVal(badCell.querySelector('input'), '500')
  out.steps.push('bad=500')
  await new Promise((r) => setTimeout(r, 800))
  out.ratio = txt(cellOf('不合格品比例'))
  out.autoCls = cellOf('不合格品比例') ? cellOf('不合格品比例').innerHTML.slice(0, 160) : ''
  // 申请人(特采理由行右侧签名格)
  const signInputs = [...document.querySelectorAll('.q-signline .q-sign-val input')]
  out.signCount = signInputs.length
  out.signValsBefore = signInputs.map((i) => i.value)
  if (signInputs[0]) setVal(signInputs[0], '测试申请人甲')
  await new Promise((r) => setTimeout(r, 400))
  out.signValsAfter = signInputs.map((i) => i.value)
  out.signRO = signInputs.map((i) => i.readOnly || i.disabled)
  return out
})
console.log('SET:', JSON.stringify(setRes, null, 1))

// 再验一次「改总数量 → 比例跟着变」
const res2 = await page.evaluate(async () => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  const cellOf = (label) => {
    const pair = [...document.querySelectorAll('.q-pair')].find((p) => txt(p.querySelector('.q-label')) === label)
    return pair ? pair.querySelector('.q-value') : null
  }
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  setVal(cellOf('总数量').querySelector('input'), '1000kg')
  await new Promise((r) => setTimeout(r, 800))
  return { ratio: txt(cellOf('不合格品比例')) }
})
console.log('RATIO AFTER TOTAL CHANGE:', JSON.stringify(res2))

await page.screenshot({ path: shot('round-05-new-draft.png') })
// 滚到纸面下半部分看申请人 / 部门意见 / 编制
await page.evaluate(() => {
  const sheet = document.querySelector('.approval-sheet')
  const box = sheet ? sheet.closest('.approval-scroll, .approval-layout, .as-scrollwrap') || sheet.parentElement : null
  if (box) box.scrollTop = 9999
  window.scrollTo(0, 9999)
})
await sleep(800)
await page.screenshot({ path: shot('round-05b-lower.png') })
console.log('DONE')
