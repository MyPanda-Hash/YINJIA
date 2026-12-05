// round-28: 重填（数量/单项判定/结论/处理意见）并保存
const task = await taskSpace('selfmade-fullflow-20261205')
const page = task.page('p1')
const out = (o) => console.log(JSON.stringify(o, null, 2))

await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_INSP_REC?docNo=ZZJY-2026-12-0002', { timeout: 60000 })
await page.waitForTimeout(4500)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }

// ① 抬头数量
const qty = await page.evaluate(() => {
  const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  const ins = [...document.querySelectorAll('.qr-head-table input')]
  const set = (i, v) => { if (ins[i]) { s.call(ins[i], v); ins[i].dispatchEvent(new Event('input', { bubbles: true })); ins[i].dispatchEvent(new Event('change', { bubbles: true })) } }
  set(2, '100'); set(3, '100'); set(4, '0')
  return ins.map((i) => i.value)
})
out({ qty })

// ② 单项判定（明细第一行第 2 个 select）
async function openSelect(sel) {
  await page.evaluate((s) => {
    const el = document.querySelector(s)
    const w = el.querySelector('.el-select__wrapper') || el
    w.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    w.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  }, sel)
  await page.waitForTimeout(500)
}
async function clickOption(text) {
  const r = await page.evaluate((txt) => {
    const items = [...document.querySelectorAll('.el-select-dropdown__item')].filter((e) => e.offsetParent !== null)
    const hit = items.find((e) => (e.textContent || '').trim() === txt)
    if (hit) { hit.dispatchEvent(new MouseEvent('click', { bubbles: true })); return true }
    return items.map((e) => (e.textContent || '').trim())
  }, text)
  await page.waitForTimeout(400)
  return r
}

await openSelect('.qr-table .c-judge')
out({ judge: await clickOption('合格') })

// ③ 检验结论
await openSelect('.qr-foot-table .qr-value:nth-of-type(1) .el-select, .qr-foot-table td:nth-child(2) .el-select')
out({ verdictOpts: await page.evaluate(() => [...document.querySelectorAll('.el-select-dropdown__item')].filter((e) => e.offsetParent !== null).map((e) => (e.textContent || '').trim())) })
out({ verdict: await clickOption('合格') })

// ④ 处理意见：自由输入（allow-create）
const typed = await page.evaluate(() => {
  const sels = [...document.querySelectorAll('.qr-foot-table .el-select')]
  const target = sels[1]
  const w = target.querySelector('.el-select__wrapper') || target
  w.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
  w.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  const inp = target.querySelector('input')
  if (!inp) return { ok: false }
  inp.focus()
  const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  s.call(inp, '让步使用')
  inp.dispatchEvent(new Event('input', { bubbles: true }))
  return { ok: true }
})
out({ typed })
await page.waitForTimeout(800)
const dOpts = await page.evaluate(() => [...document.querySelectorAll('.el-select-dropdown__item')].filter((e) => e.offsetParent !== null).map((e) => (e.textContent || '').trim()))
out({ disposalOptions: dOpts })
const dPick = await page.evaluate(() => {
  const items = [...document.querySelectorAll('.el-select-dropdown__item')].filter((e) => e.offsetParent !== null)
  const hit = items.find((e) => (e.textContent || '').trim() === '让步使用')
  if (hit) { hit.dispatchEvent(new MouseEvent('click', { bubbles: true })); return 'clicked-option' }
  const inp = document.activeElement
  if (inp && inp.tagName === 'INPUT') {
    inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    inp.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }))
    return 'enter'
  }
  return 'none'
})
out({ dPick })
await page.waitForTimeout(700)

out({
  state: await page.evaluate(() => {
    const t = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
    return {
      selects: [...document.querySelectorAll('.qc-rec-sheet .el-select')].map(t),
      inputs: [...document.querySelectorAll('.qr-head-table input')].map((i) => i.value),
    }
  }),
})

await page.evaluate(() => {
  const b = [...document.querySelectorAll('.as-side-btn, button')].find((x) => (x.textContent || '').trim() === '保存')
  if (b) b.click()
})
await page.waitForTimeout(4500)
out({
  afterSave: await page.evaluate(() => {
    const t = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
    return {
      toasts: [...document.querySelectorAll('.el-message')].map(t),
      dialogs: [...document.querySelectorAll('.el-message-box')].map(t),
      bodyTail: (document.body.innerText || '').slice(-240),
    }
  }),
})
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfmade-fullflow-20261205/round-28-saved.png', fullPage: false })
task.finish({ keep: [] })
