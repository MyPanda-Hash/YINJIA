const task = await taskSpace('selfmade-insp-20261204')
const page = task.page('p1')

async function pickOption(selectSel, optionText) {
  await page.click(selectSel)
  await page.waitForTimeout(350)
  const ok = await page.evaluate((txt) => {
    const items = [...document.querySelectorAll('.el-select-dropdown__item')].filter((e) => e.offsetParent !== null)
    const it = items.find((e) => (e.textContent || '').trim() === txt || (e.textContent || '').includes(txt))
    if (!it) return { clicked: false, visible: items.map((e) => (e.textContent || '').trim()).slice(0, 20) }
    it.click()
    return { clicked: true }
  }, optionText)
  await page.waitForTimeout(300)
  return ok
}

await page.fill('.qr-head-table tr:nth-child(3) td:nth-child(4) input', '100')
await page.fill('.qr-head-table tr:nth-child(4) td:nth-child(2) input', '90')
await page.fill('.qr-head-table tr:nth-child(4) td:nth-child(4) input', '10')
const r1 = await pickOption('.qr-table tbody tr:first-child .el-select >> nth=1', '合格')
const r2 = await pickOption('.qr-foot-table .el-select >> nth=0', '不合格')
const r3 = await pickOption('.qr-foot-table .el-select >> nth=1', '让步使用')
console.log(JSON.stringify({ r1, r2, r3 }))

const vals = await page.evaluate(() => {
  const sheet = document.querySelector('.qc-rec-sheet')
  const inputs = [...sheet.querySelectorAll('.qr-head-table input')].map((i) => i.value)
  const sels = [...sheet.querySelectorAll('.el-select')].map((s) => (s.innerText || '').replace(/\s+/g, ' ').trim())
  return { inputs, sels }
})
console.log(JSON.stringify(vals, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfmade-insp-20261204/round-06-filled.png', fullPage: false })
