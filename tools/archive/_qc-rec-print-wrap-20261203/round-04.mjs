// round-04: 改后复测 —— 编辑态能看全文 + 打印态换行印全文、不印控件/占位符
import fs from 'node:fs'

const OUT = 'D:/workspace/yinjia/_scratch/ego-qc-rec-print-20261203'
const task = await taskSpace('qc-insp-rec-print-20261203')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/QC_INSP_REC', { timeout: 60000 })
await page.waitForTimeout(4000)

const LONG_STD = '+80≤15%、-3250≤5% (15%≤80≤25%≤25%让步接收, >25拒收, -325>7拒收)'
const LONG_STD2 = '砷增加量≤0.001mg/L\n铝增加量≤0.04mg/L\n铅增加量≤0.001mg/L\n铁增加量≤0.06mg/L\n锰增加量≤0.03mg/L\n锌增加量≤0.2mg/L'
const LONG_METHOD = '称取样品100g，用80、150、250、325目筛网分20分钟，每档筛上物称重并记录筛余率，重复两次取平均值'
const LONG_METHOD2 = '称取10g炭粉用100ml纯水搅拌清洗3次，炭粉:纯水(1:10)，第一次…'

const clickAdd = await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.approval-side .as-side-btn')].find((el) => (el.textContent || '').trim() === '新增')
  if (btn) { btn.click(); return true }
  return false
})
console.log('clickAdd', clickAdd)
await page.waitForTimeout(4000)

for (let i = 0; i < 2; i++) {
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.qc-rec-sheet .qr-add')].find((el) => (el.textContent || '').includes('新增检验项'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(500)
}

const filled = await page.evaluate(({ LONG_STD, LONG_STD2, LONG_METHOD, LONG_METHOD2 }) => {
  const rows = [...document.querySelectorAll('.qc-rec-sheet .qr-table tbody tr')]
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(
      el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype,
      'value',
    ).set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const out = []
  rows.forEach((tr, i) => {
    const tdItem = tr.querySelector('td.c-item')
    const tdStd = tr.querySelector('td.c-std')
    const tdMtd = tr.querySelector('td.c-method')
    const tdJudge = tr.querySelector('td.c-judge')
    const std = tdStd?.querySelector('textarea')
    const mtd = tdMtd?.querySelector('textarea') || tdMtd?.querySelector('input')
    if (std) setVal(std, i === 0 ? LONG_STD : LONG_STD2)
    if (mtd) setVal(mtd, i === 0 ? LONG_METHOD : LONG_METHOD2)
    // 检验项 / 单项判定 也用真实值,验打印不印「请选择」
    const sel = tdItem?.querySelector('.el-select')
    if (sel) {
      const inner = sel.querySelector('.el-select__wrapper') || sel
      inner.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    }
    out.push({ row: i, stdTag: std?.tagName || null, mtdTag: mtd?.tagName || null })
  })
  return out
}, { LONG_STD, LONG_STD2, LONG_METHOD, LONG_METHOD2 })
console.log('filled', JSON.stringify(filled))
await page.waitForTimeout(1200)

// 检验项/判定 用 Vue 事件不易直接写,这里直接给输入框派发键盘不可靠 —— 只做「有值」的模拟:
// 通过 el-select 的内部 input 输入再回车太脆,改为直接验证打印层只印「值」,空值就是空。
const measure = () => page.evaluate(() => {
  const rows = [...document.querySelectorAll('.qc-rec-sheet .qr-table tbody tr')]
  const cell = (td) => {
    if (!td) return null
    const ta = td.querySelector('.el-textarea__inner')
    const inp = td.querySelector('.el-input__inner')
    const printLayer = td.querySelector('.qr-print-only')
    const ctl = ta || inp
    return {
      tag: ctl ? ctl.tagName : null,
      w: Math.round(td.getBoundingClientRect().width),
      h: Math.round(td.getBoundingClientRect().height),
      ctlH: ctl ? Math.round(ctl.getBoundingClientRect().height) : null,
      scrollH: ctl ? ctl.scrollHeight : null,
      printLayerVisible: printLayer ? getComputedStyle(printLayer).display !== 'none' : null,
      printLayerText: printLayer ? (printLayer.textContent || '').length : null,
      printLayerH: printLayer ? Math.round(printLayer.getBoundingClientRect().height) : null,
    }
  }
  return rows.map((tr) => {
    const tds = [...tr.children]
    return { std: cell(tds[1]), mtd: cell(tds[2]) }
  })
})
console.log('EDIT-MODE', JSON.stringify(await measure(), null, 2))

await page.evaluate(() => document.body.classList.add('approval-printing'))
await page.cdp('Emulation.setEmulatedMedia', { media: 'print' })
await page.waitForTimeout(1200)
console.log('PRINT-MODE', JSON.stringify(await measure(), null, 2))
console.log('controlsVisibleInPrint', await page.evaluate(() => {
  const s = document.querySelector('.qc-rec-sheet')
  return {
    inputs: [...s.querySelectorAll('.qr-cell-input')].filter((el) => getComputedStyle(el).display !== 'none').length,
    placeholders: (s.innerText.match(/请选择/g) || []).length,
    printLayers: [...s.querySelectorAll('.qr-print-only')].filter((el) => getComputedStyle(el).display !== 'none').length,
  }
}))
await page.screenshot({ path: OUT + '/round-04-print.png', fullPage: true })

// 走真实打印通道落 PDF,数页数(纸面是否被切页)
try {
  const pdf = await page.cdp('Page.printToPDF', {
    printBackground: true,
    preferCSSPageSize: true,
    marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0,
  })
  fs.writeFileSync(OUT + '/round-04-print.pdf', Buffer.from(pdf.data, 'base64'))
  const buf = fs.readFileSync(OUT + '/round-04-print.pdf')
  const txt = buf.toString('latin1')
  const pages = (txt.match(/\/Type\s*\/Page[^s]/g) || []).length
  console.log('PDF pages', pages, 'bytes', buf.length)
} catch (e) {
  console.log('printToPDF failed: ' + e.message)
}

await page.cdp('Emulation.setEmulatedMedia', { media: '' })
await page.evaluate(() => document.body.classList.remove('approval-printing'))
await page.goto('about:blank')
await page.waitForTimeout(2500)
await task.finish({ keep: [] })
