// round-07: 按用户截图那张单的真实 8 行文字复测(不改任何单据字段,只填检出/方法两列),看纸面页数
import fs from 'node:fs'

const OUT = 'D:/workspace/yinjia/_scratch/ego-qc-rec-print-20261203'
const task = await taskSpace('qc-insp-rec-print-20261203')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/QC_INSP_REC', { timeout: 60000 })
await page.waitForTimeout(4000)

const ROWS = [
  ['+80≤15%、-3250≤5% (15%≤80≤25%≤25%让步接收, >25拒收, -325>7拒收)', '称取样品100g，用80、150、250、325目筛网分20分钟，每档筛上物称重并记录筛余率，重复两次取平均值'],
  ['≤8%合格 (8%-10%让步接收, >10%拒收)', '称取3g样品置水分仪中测量'],
  ['≤5% (5%-6%让步接收, >6%拒收)', '称取炭粉置破碎机中进行破碎，破碎后将样品用200目筛网进行筛分'],
  ['≤5合格 (5-5.2允收)', '将120℃烘烤4h干燥后的活性炭粉，取10g干燥后的活性炭粉放入锥形瓶'],
  ['≤1500合格 (1500-1800让步接收, >1800拒收)', '将120℃烘烤4h干燥后的活性炭粉，取10g干燥后的活性炭粉放入锥形瓶'],
  ['≥950', '称取炭粉置破碎机中进行破碎，破碎后将样品用200目筛网进行筛分'],
  ['振实密度搜集数据', '称取炭粉试样40-60g左右，倒入振实密度仪上方100ml量筒中，震动至体积不变'],
  ['砷增加量≤0.001mg/L\n铝增加量≤0.04mg/L\n铅增加量≤0.001mg/L\n铁增加量≤0.06mg/L\n锰增加量≤0.03mg/L\n锌增加量≤0.2mg/L', '称取10g炭粉用100ml纯水搅拌清洗3次，炭粉:纯水(1:10)，第一次…'],
]

await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.approval-side .as-side-btn')].find((el) => (el.textContent || '').trim() === '新增')
  if (btn) btn.click()
})
await page.waitForTimeout(4000)
for (let i = 0; i < ROWS.length; i++) {
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.qc-rec-sheet .qr-add')].find((el) => (el.textContent || '').includes('新增检验项'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(350)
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
    if (std) setVal(std, ROWS[i][0])
    if (mtd) setVal(mtd, ROWS[i][1])
  })
}, ROWS)
await page.waitForTimeout(1500)

const edit = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.qc-rec-sheet .qr-table tbody tr')]
  return {
    rows: rows.length,
    allVisible: rows.every((tr) => {
      const std = tr.querySelector('td.c-std textarea')
      const mtd = tr.querySelector('td.c-method textarea')
      return (!std || std.scrollHeight === std.clientHeight) && (!mtd || mtd.scrollHeight === mtd.clientHeight)
    }),
    tableH: Math.round(document.querySelector('.qc-rec-sheet .qr-table').getBoundingClientRect().height),
    sheetW: Math.round(document.querySelector('.qc-rec-sheet').getBoundingClientRect().width),
  }
})
console.log('EDIT', JSON.stringify(edit))

await page.evaluate(() => document.body.classList.add('approval-printing'))
await page.waitForTimeout(800)
const pdf = await page.cdp('Page.printToPDF', {
  printBackground: true,
  preferCSSPageSize: true,
  marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0,
})
const p = OUT + '/round-07-print.pdf'
fs.writeFileSync(p, Buffer.from(pdf.data, 'base64'))
const txt = fs.readFileSync(p).toString('latin1')
console.log('PDF pages', (txt.match(/\/Type\s*\/Page[^s]/g) || []).length, 'bytes', fs.statSync(p).size)
await page.evaluate(() => document.body.classList.remove('approval-printing'))

// 删除本轮草稿
await page.waitForTimeout(500)
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.approval-side .as-side-btn')].find((el) => (el.textContent || '').trim() === '删除')
  if (btn) btn.click()
})
await page.waitForTimeout(1200)
await page.evaluate(() => {
  const box = document.querySelector('.el-message-box')
  const b = box && [...box.querySelectorAll('button')].find((x) => /确定|删除|确认/.test((x.textContent || '').trim()))
  if (b) b.click()
})
await page.waitForTimeout(3500)
console.log('AFTER', await page.evaluate(() => ({
  count: (document.querySelector('.approval-side')?.innerText || '').match(/第\s*\d+\s*\/\s*(\d+)/)?.[1] || '',
  status: (document.querySelector('.approval-side')?.innerText || '').replace(/\s+/g, ' ').slice(0, 40),
})))
await task.finish({ keep: [] })
