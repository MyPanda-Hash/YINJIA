// round-15: 强制校验实测 —— 违规描红 + 常驻红字 + 保存/保存为草稿都被拦
const OUT = 'D:/workspace/yinjia/_scratch/ego-selinsp-fill-20261204'
const task = await taskSpace('selinsp-fill-20261204')
const page = task.page('p1')

const H = '.qc-rec-sheet .qr-head-table'
const SEL = {
  送检: H + ' tbody tr:nth-child(3) td:nth-child(4)',
  合格: H + ' tbody tr:nth-child(4) td:nth-child(2)',
  不合格: H + ' tbody tr:nth-child(4) td:nth-child(4)',
}

async function type(sel, v) {
  await page.click(sel, { timeout: 5000 })
  await page.waitForTimeout(120)
  await page.keyboard.press('Control+A')
  await page.keyboard.type(v, { delay: 40 })
  await page.waitForTimeout(150)
}
const ui = () => page.evaluate(() => {
  const err = document.querySelector('.qc-rec-sheet .qr-qty-err')
  const cells = [...document.querySelectorAll('.qc-rec-sheet .qr-head-table td')]
    .filter((td) => td.classList.contains('qr-cell-error'))
    .map((td) => ({ key: td.querySelector('input') ? 'input' : 'text', val: td.querySelector('input')?.value ?? (td.innerText || '').trim() }))
  return {
    strip: err ? (err.innerText || '').replace(/\s+/g, ' ').trim() : null,
    redCells: cells,
    sideBtns: [...document.querySelectorAll('.approval-side .as-side-btn')].map((b) => (b.textContent || '').trim()).filter(Boolean),
  }
})

await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_INSP_REC?docNo=ZZJY-2026-12-0002', { timeout: 60000 })
await page.waitForTimeout(8000)
await page.evaluate(() => document.querySelector('.qc-rec-sheet .qr-carry-btn')?.click())
await page.waitForTimeout(3500)

// ① 合法值 → 无红字
await type(SEL.送检, '100'); await type(SEL.合格, '90'); await type(SEL.不合格, '10')
console.log('合法', JSON.stringify(await ui()))

// ② 改成违规(送检1/合格1/不合格111) → 描红 + 常驻红字
await type(SEL.送检, '1'); await type(SEL.合格, '1'); await type(SEL.不合格, '111')
await page.waitForTimeout(600)
console.log('违规', JSON.stringify(await ui(), null, 1))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) {}
await page.screenshot({ path: OUT + '/round-15-error.png', fullPage: false })

// ③ 「保存」必须被前端直接拦下(不发请求)
await page.evaluate(() => document.querySelectorAll('.el-message').forEach((e) => e.remove()))
const clickBtn = (label) => page.evaluate((label) => {
  const b = [...document.querySelectorAll('.approval-side .as-side-btn')].find((el) => (el.textContent || '').trim() === label)
  if (b) { b.click(); return true }
  return false
}, label)

const clickedSave = await clickBtn('保存')
await page.waitForTimeout(500)
console.log('SAVE_MSGS', JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.el-message, .el-message-box__message')].map((e) => ({ cls: e.className, text: (e.innerText || '').replace(/\s+/g, ' ').trim() })))))
await page.waitForTimeout(2500)

// ④ 「保存为草稿」也必须被拦
await page.evaluate(() => document.querySelectorAll('.el-message').forEach((e) => e.remove()))
const clickedDraft = await clickBtn('保存为草稿')
await page.waitForTimeout(700)
console.log('DRAFT', JSON.stringify({ clickedDraft, msgs: await page.evaluate(() => [...document.querySelectorAll('.el-message')].map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim())) }))

// ⑤ 改回合法 → 红字消失
await type(SEL.送检, '100'); await type(SEL.合格, '90'); await type(SEL.不合格, '10')
await page.waitForTimeout(500)
console.log('改回合', JSON.stringify(await ui()))
await page.screenshot({ path: OUT + '/round-15-ok.png', fullPage: false })
console.log('DONE')
