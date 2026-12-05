// round-30: 带入检验要求 → 填数 → 单项判定/结论/处理意见 → 保存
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

// ① 点「带入检验要求」
const carry = await page.evaluate(() => {
  const el = [...document.querySelectorAll('.qc-rec-sheet *')].find((x) => (x.textContent || '').trim() === '带入检验要求')
  if (el) { el.click(); return true }
  return [...document.querySelectorAll('.qc-rec-sheet *')].filter((x) => (x.textContent || '').trim().includes('带入')).slice(0, 5).map((x) => (x.textContent || '').trim())
})
out({ carry })
await page.waitForTimeout(3000)
const items = await page.evaluate(() => [...document.querySelectorAll('.qr-table tbody tr')].map((r) => (r.textContent || '').replace(/\s+/g, ' ').trim()))
out({ items })

// ② 抬头数量
const qty = await page.evaluate(() => {
  const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  const ins = [...document.querySelectorAll('.qr-head-table input')]
  const set = (i, v) => { if (ins[i]) { s.call(ins[i], v); ins[i].dispatchEvent(new Event('input', { bubbles: true })); ins[i].dispatchEvent(new Event('change', { bubbles: true })) } }
  set(2, '100'); set(3, '100'); set(4, '0')
  return ins.map((i) => i.value)
})
out({ qty })

// ③ 单项判定（明细行的 select）
const clickSelectByIndex = async (scopeSel, idx) => {
  return page.evaluate(({ scopeSel, idx }) => {
    const scope = document.querySelector(scopeSel)
    if (!scope) return 'no-scope'
    const sels = [...scope.querySelectorAll('.el-select')]
    const target = sels[idx]
    if (!target) return 'no-select'
    const w = target.querySelector('.el-select__wrapper') || target
    w.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    w.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    return 'ok'
  }, { scopeSel, idx })
}
const dumpDropdown = () => page.evaluate(() => [...document.querySelectorAll('.el-select-dropdown__item')].filter((e) => e.offsetParent !== null).map((e) => (e.textContent || '').trim()))
const clickDropdown = async (txt) => {
  const r = await page.evaluate((t) => {
    const items = [...document.querySelectorAll('.el-select-dropdown__item')].filter((e) => e.offsetParent !== null)
    const hit = items.find((e) => (e.textContent || '').trim() === t)
    if (hit) { hit.dispatchEvent(new MouseEvent('click', { bubbles: true })); return true }
    return false
  }, txt)
  await page.waitForTimeout(400)
  return r
}

out({ judgeOpen: await clickSelectByIndex('.qr-table', 1) })
await page.waitForTimeout(600)
out({ judgeOpts: await dumpDropdown() })
out({ judgePick: await clickDropdown('合格') })

// ④ 检验结论（表尾第 1 个 select）
out({ verdictOpen: await clickSelectByIndex('.qr-foot-table', 0) })
await page.waitForTimeout(600)
out({ verdictOpts: await dumpDropdown() })
out({ verdictPick: await clickDropdown('合格') })

// ⑤ 处理意见（表尾第 2 个 select，可自由输入）
const dOpen = await page.evaluate(() => {
  const scope = document.querySelector('.qr-foot-table')
  const sels = [...scope.querySelectorAll('.el-select')]
  const target = sels[1]
  const w = target.querySelector('.el-select__wrapper') || target
  w.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
  w.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  const inp = target.querySelector('input')
  if (inp) {
    inp.focus()
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(inp, '让步使用')
    inp.dispatchEvent(new Event('input', { bubbles: true }))
  }
  return !!inp
})
out({ disposalOpen: dOpen })
await page.waitForTimeout(800)
out({ disposalOpts: await dumpDropdown() })
let dPick = await clickDropdown('让步使用')
if (!dPick) {
  const typed = await page.evaluate(() => {
    const scope = document.querySelector('.qr-foot-table')
    const inp = [...scope.querySelectorAll('.el-select')][1].querySelector('input')
    if (!inp) return 'no-input'
    inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    inp.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }))
    return inp.value
  })
  dPick = 'enter:' + typed
}
out({ disposalPick: dPick })
await page.waitForTimeout(500)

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
      bodyTail: (document.body.innerText || '').slice(-200),
    }
  }),
})
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfmade-fullflow-20261205/round-30-saved.png', fullPage: false })
task.finish({ keep: [] })
