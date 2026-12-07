// round-26: 补「处理意见」（标准库可自由输入）→ 再保存
const task = await taskSpace('selfmade-fullflow-20261205')
const page = task.page('p1')
const out = (o) => console.log(JSON.stringify(o, null, 2))

// 关掉「必填未填」提示框（若有）
await page.evaluate(() => {
  const box = document.querySelector('.el-message-box')
  if (box) {
    const b = [...box.querySelectorAll('button')].find((x) => /去填写|确定|关闭/.test((x.textContent || '').trim()))
    if (b) b.click()
    else box.querySelector('.el-message-box__headerbtn')?.click()
  }
})
await page.waitForTimeout(800)

// 打开「处理意见」下拉（表尾第 2 个 el-select）
await page.evaluate(() => {
  const box = document.querySelector('.qr-foot-table')
  const sels = [...box.querySelectorAll('.el-select')]
  const target = sels[1]
  const w = target.querySelector('.el-select__wrapper') || target
  w.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
  w.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  const inp = target.querySelector('input')
  if (inp) inp.focus()
})
await page.waitForTimeout(600)

// 在 el-select 的输入框里敲「让步使用」，让它成为可创建项
const typed = await page.evaluate(() => {
  const box = document.querySelector('.qr-foot-table')
  const sels = [...box.querySelectorAll('.el-select')]
  const inp = sels[1] && sels[1].querySelector('input')
  if (!inp) return { ok: false }
  const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  s.call(inp, '让步使用')
  inp.dispatchEvent(new Event('input', { bubbles: true }))
  inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
  inp.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowDown', bubbles: true }))
  return { ok: true }
})
out({ typed })
await page.waitForTimeout(900)

const opts = await page.evaluate(() => [...document.querySelectorAll('.el-select-dropdown__item')].map((x) => (x.textContent || '').trim()))
out({ options: opts })

const picked = await page.evaluate(() => {
  const items = [...document.querySelectorAll('.el-select-dropdown__item')].filter((e) => e.offsetParent !== null)
  const hit = items.find((e) => (e.textContent || '').trim() === '让步使用')
  if (hit) { hit.dispatchEvent(new MouseEvent('click', { bubbles: true })); return true }
  // 允许创建:直接回车
  const inp = document.querySelector('.qr-foot-table .el-select:nth-of-type(2) input') || document.activeElement
  if (inp && inp.dispatchEvent) {
    inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    inp.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }))
  }
  return false
})
out({ picked })
await page.waitForTimeout(700)

const state = await page.evaluate(() => {
  const t = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    selects: [...document.querySelectorAll('.qc-rec-sheet .el-select')].map(t),
    footInputs: [...document.querySelectorAll('.qr-foot-table input')].map((i) => i.value),
  }
})
out({ state })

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
      bodyTail: (document.body.innerText || '').slice(-260),
    }
  }),
})
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfmade-fullflow-20261205/round-26-saved.png', fullPage: false })
task.finish({ keep: [] })
