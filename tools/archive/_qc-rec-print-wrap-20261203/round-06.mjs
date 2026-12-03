// round-06: 最终验收 —— 屏幕能看到全文、打印整段换行不截断;造的空草稿在本轮内删除
import fs from 'node:fs'

const OUT = 'D:/workspace/yinjia/_scratch/ego-qc-rec-print-20261203'
const task = await taskSpace('qc-insp-rec-print-20261203')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/QC_INSP_REC', { timeout: 60000 })
await page.waitForTimeout(4000)

const ROWS = [
  {
    std: '+80≤15%、-3250≤5% (15%≤80≤25%≤25%让步接收, >25拒收, -325>7拒收)',
    mtd: '称取样品100g，用80、150、250、325目筛网分20分钟，每档筛上物称重并记录筛余率，重复两次取平均值',
  },
  { std: '≤8%合格 (8%-10%让步接收, >10%拒收)', mtd: '称取3g样品置水分仪中测量' },
  { std: '≤5% (5%-6%让步接收, >6%拒收)', mtd: '称取炭粉置破碎机中进行破碎，破碎后将样品用200目筛网进行筛分' },
  { std: '≤5合格 (5-5.2允收)', mtd: '将120℃烘烤4h干燥后的活性炭粉，取10g干燥后的活性炭粉放入锥形瓶' },
  {
    std: '砷增加量≤0.001mg/L\n铝增加量≤0.04mg/L\n铅增加量≤0.001mg/L\n铁增加量≤0.06mg/L\n锰增加量≤0.03mg/L\n锌增加量≤0.2mg/L',
    mtd: '称取10g炭粉用100ml纯水搅拌清洗3次，炭粉:纯水(1:10)，第一次…',
  },
]

const clickAdd = await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.approval-side .as-side-btn')].find((el) => (el.textContent || '').trim() === '新增')
  if (btn) { btn.click(); return true }
  return false
})
console.log('clickAdd', clickAdd)
await page.waitForTimeout(4000)

for (let i = 0; i < ROWS.length; i++) {
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.qc-rec-sheet .qr-add')].find((el) => (el.textContent || '').includes('新增检验项'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(400)
}

await page.evaluate((ROWS) => {
  const rows = [...document.querySelectorAll('.qc-rec-sheet .qr-table tbody tr')]
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  rows.forEach((tr, i) => {
    if (!ROWS[i]) return
    const std = tr.querySelector('td.c-std textarea')
    const mtd = tr.querySelector('td.c-method textarea')
    if (std) setVal(std, ROWS[i].std)
    if (mtd) setVal(mtd, ROWS[i].mtd)
  })
}, ROWS)
await page.waitForTimeout(1500)

const edit = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.qc-rec-sheet .qr-table tbody tr')]
  return rows.map((tr) => {
    const std = tr.querySelector('td.c-std textarea')
    const mtd = tr.querySelector('td.c-method textarea')
    return {
      stdVisible: std ? std.scrollHeight === std.clientHeight && std.value.length > 0 : false,
      mtdVisible: mtd ? mtd.scrollHeight === mtd.clientHeight && mtd.value.length > 0 : false,
      rowH: Math.round(tr.getBoundingClientRect().height),
      stdLen: std?.value.length || 0,
      mtdLen: mtd?.value.length || 0,
    }
  })
})
console.log('EDIT (full text visible = scrollHeight==clientHeight)', JSON.stringify(edit))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: OUT + '/round-06-screen.png', fullPage: true })

await page.evaluate(() => document.body.classList.add('approval-printing'))
await page.waitForTimeout(1500)
const printed = await page.evaluate(() => {
  const sheet = document.querySelector('.qc-rec-sheet')
  const layers = [...sheet.querySelectorAll('.qr-print-only')].filter((el) => getComputedStyle(el).display !== 'none')
  const ctlVisible = [...sheet.querySelectorAll('.qr-cell-input')].filter((el) => getComputedStyle(el).display !== 'none').length
  return {
    layers: layers.length,
    ctlVisible,
    placeholders: (sheet.innerText.match(/请选择|选择日期|点击选择/g) || []).length,
    methodTexts: [...sheet.querySelectorAll('td.c-method .qr-print-only')].map((el) => (el.textContent || '').length),
    tableH: Math.round(sheet.querySelector('.qr-table').getBoundingClientRect().height),
  }
})
console.log('PRINT', JSON.stringify(printed))
await page.screenshot({ path: OUT + '/round-06-print.png', fullPage: true })

const pdf = await page.cdp('Page.printToPDF', {
  printBackground: true,
  preferCSSPageSize: true,
  marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0,
})
const pdfPath = OUT + '/round-06-print.pdf'
fs.writeFileSync(pdfPath, Buffer.from(pdf.data, 'base64'))
const txt = fs.readFileSync(pdfPath).toString('latin1')
console.log('PDF pages', (txt.match(/\/Type\s*\/Page[^s]/g) || []).length, 'bytes', fs.statSync(pdfPath).size)

await page.evaluate(() => document.body.classList.remove('approval-printing'))
await page.waitForTimeout(500)

// 删掉本轮造的空草稿
const del = await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.approval-side .as-side-btn')].find((el) => (el.textContent || '').trim() === '删除')
  if (btn) { btn.click(); return true }
  return false
})
await page.waitForTimeout(1200)
const ok = await page.evaluate(() => {
  const box = document.querySelector('.el-message-box')
  if (!box) return false
  const b = [...box.querySelectorAll('button')].find((x) => /确定|删除|确认/.test((x.textContent || '').trim()))
  if (b) { b.click(); return true }
  return false
})
await page.waitForTimeout(3500)
const after = await page.evaluate(() => ({
  msg: (document.querySelector('.el-message')?.textContent || '').trim(),
  count: (document.querySelector('.approval-side')?.innerText || '').match(/第\s*\d+\s*\/\s*(\d+)/)?.[1] || '',
}))
console.log('CLEANUP', JSON.stringify({ del, ok, ...after }))
await task.finish({ keep: [] })
