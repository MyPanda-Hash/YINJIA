// round-25: 填检验（送检 100 / 合格 100 / 不合格 0、单项判定=合格、结论=合格）+ 保存
const task = await taskSpace('selfmade-fullflow-20261205')
const page = task.page('p1')
const out = (o) => console.log(JSON.stringify(o, null, 2))

await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_INSP_REC?docNo=ZZJY-2026-12-0002', { timeout: 60000 })
await page.waitForTimeout(4500)

async function pickSelect(index, optText, container = '.qc-rec-sheet') {
  await page.evaluate(({ index, container }) => {
    const box = document.querySelector(container)
    if (!box) return
    const sels = [...box.querySelectorAll('.el-select')].filter((s) => s.offsetParent !== null)
    const target = sels[index]
    if (!target) return
    const w = target.querySelector('.el-select__wrapper') || target
    w.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    w.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  }, { index, container })
  await page.waitForTimeout(600)
  const picked = await page.evaluate((txt) => {
    const items = [...document.querySelectorAll('.el-select-dropdown__item')].filter((e) => e.offsetParent !== null)
    const hit = items.find((e) => (e.textContent || '').trim() === txt)
      || items.find((e) => (e.textContent || '').includes(txt))
    if (!hit) return { ok: false, options: items.map((e) => (e.textContent || '').trim()).slice(0, 15) }
    hit.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    hit.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    return { ok: true, text: (hit.textContent || '').trim() }
  }, optText)
  await page.waitForTimeout(400)
  return picked
}

// 抬头三个数量：index 2/3/4（0=主批次 1=检验日期）
const filled = await page.evaluate(() => {
  const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  const ins = [...document.querySelectorAll('.qr-head-table input')]
  const set = (i, v) => { if (ins[i]) { s.call(ins[i], v); ins[i].dispatchEvent(new Event('input', { bubbles: true })); ins[i].dispatchEvent(new Event('change', { bubbles: true })) } }
  set(2, '100')
  set(3, '100')
  set(4, '0')
  return ins.map((i) => i.value)
})
out({ headInputs: filled })

// 单项判定（明细第一行第 2 个 el-select）
out({ judgement: await pickSelect(1, '合格', '.qr-table') })

// 检验结论 / 处理意见（表尾两个 select）
out({ verdict: await pickSelect(0, '合格', '.qr-foot-table') })
out({ disposal: await pickSelect(1, '让步使用', '.qr-foot-table') })

const before = await page.evaluate(() => {
  const t = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    selects: [...document.querySelectorAll('.qc-rec-sheet .el-select')].map(t),
    inputs: [...document.querySelectorAll('.qc-rec-sheet .qr-head-table input')].map((i) => i.value),
  }
})
out({ before })

await page.evaluate(() => {
  const b = [...document.querySelectorAll('.as-side-btn, button')].find((x) => (x.textContent || '').trim() === '保存')
  if (b) b.click()
})
await page.waitForTimeout(4500)
const after = await page.evaluate(() => {
  const t = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    toasts: [...document.querySelectorAll('.el-message')].map(t),
    dialogs: [...document.querySelectorAll('.el-message-box')].map(t),
    bodyTail: (document.body.innerText || '').slice(-300),
  }
})
out({ afterSave: after })
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfmade-fullflow-20261205/round-25-saved.png', fullPage: false })
task.finish({ keep: [] })
