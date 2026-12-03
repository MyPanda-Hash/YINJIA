// round-03: 在测试账套新建一张草稿(不保存),填入截图里的长文本,量编辑态 / 打印态的实际渲染
const OUT = 'D:/workspace/yinjia/_scratch/ego-qc-rec-print-20261203'
const task = await taskSpace('qc-insp-rec-print-20261203')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/QC_INSP_REC', { timeout: 60000 })
await page.waitForTimeout(4000)

const LONG_STD = '+80≤15%、-3250≤5% (15%≤80≤25%≤25%让步接收, >25拒收, -325>7拒收)'
const LONG_METHOD = '称取样品100g，用80、150、250、325目筛网分20分钟，每档筛上物称重并记录筛余率，重复两次取平均值'
const LONG_METHOD2 = '称取10g炭粉用100ml纯水搅拌清洗3次，炭粉:纯水(1:10)，第一次…'

// ① 点侧栏「新增」建一张空白草稿(测试账套;不保存即撤回)
const clickAdd = await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.approval-side .as-side-btn')]
    .find((el) => (el.textContent || '').trim() === '新增')
  if (btn) { btn.click(); return true }
  return false
})
console.log('clickAdd', clickAdd)
await page.waitForTimeout(4000)

const draft = await page.evaluate(() => ({
  inputs: document.querySelectorAll('.qc-rec-sheet .el-input__inner').length,
  selects: document.querySelectorAll('.qc-rec-sheet .el-select').length,
  side: (document.querySelector('.approval-side')?.innerText || '').replace(/\s+/g, ' ').slice(0, 80),
  doc: (document.querySelector('.qr-doclink')?.textContent || '').replace(/\s+/g, ' ').trim(),
  rows: document.querySelectorAll('.qc-rec-sheet .qr-table tbody tr').length,
}))
console.log('draft', JSON.stringify(draft))

// ② 新增两行检验项
for (let i = 0; i < 2; i++) {
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.qc-rec-sheet .qr-add')]
      .find((el) => (el.textContent || '').includes('新增检验项'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(600)
}

// ③ 把长文本写进「检测标准 / 检验方法」(只改 DOM,不保存)
const filled = await page.evaluate(({ LONG_STD, LONG_METHOD, LONG_METHOD2 }) => {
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
    const tdStd = tr.querySelector('td.c-std')
    const tdMtd = tr.querySelector('td.c-method')
    const std = tdStd?.querySelector('textarea')
    const mtd = tdMtd?.querySelector('input.el-input__inner') || tdMtd?.querySelector('textarea')
    if (std) setVal(std, i === 0 ? LONG_STD : '≤5% (5%-6%让步接收, >6%拒收)')
    if (mtd) setVal(mtd, i === 0 ? LONG_METHOD : LONG_METHOD2)
    out.push({ row: i, stdTag: std?.tagName || null, mtdTag: mtd?.tagName || null })
  })
  return out
}, { LONG_STD, LONG_METHOD, LONG_METHOD2 })
console.log('filled', JSON.stringify(filled))
await page.waitForTimeout(1200)

// ④ 量编辑态:文字有没有换行、是否被截断
const measure = () => page.evaluate(() => {
  const rows = [...document.querySelectorAll('.qc-rec-sheet .qr-table tbody tr')]
  const cell = (td) => {
    if (!td) return null
    const inp = td.querySelector('.el-input__inner')
    const ta = td.querySelector('.el-textarea__inner')
    const ctl = ta || inp
    const box = ctl ? getComputedStyle(ctl) : null
    return {
      tag: ctl ? ctl.tagName : null,
      value: (ctl?.value || '').slice(0, 40),
      w: Math.round(td.getBoundingClientRect().width),
      h: Math.round(td.getBoundingClientRect().height),
      ctlW: ctl ? Math.round(ctl.getBoundingClientRect().width) : null,
      ctlH: ctl ? Math.round(ctl.getBoundingClientRect().height) : null,
      scrollW: ctl ? ctl.scrollWidth : null,
      scrollH: ctl ? ctl.scrollHeight : null,
      whiteSpace: box?.whiteSpace || null,
      overflow: box?.overflow || null,
      textOverflow: box?.textOverflow || null,
    }
  }
  return rows.map((tr) => {
    const tds = [...tr.children]
    return { item: (tds[0]?.innerText || '').trim(), std: cell(tds[1]), mtd: cell(tds[2]) }
  })
})
console.log('EDIT-MODE', JSON.stringify(await measure(), null, 2))

// ⑤ 打印态:加 approval-printing + 模拟 print media,量同一批格子
const printed = await page.evaluate(() => document.body.classList.add('approval-printing'))
await page.cdp('Emulation.setEmulatedMedia', { media: 'print' })
await page.waitForTimeout(1200)
console.log('PRINT-MODE', JSON.stringify(await measure(), null, 2))
console.log('printSheetW', await page.evaluate(() => {
  const s = document.querySelector('.qc-rec-sheet')
  const t = document.querySelector('.qc-rec-sheet .qr-table')
  return { sheet: Math.round(s.getBoundingClientRect().width), table: Math.round(t.getBoundingClientRect().width) }
}))
await page.screenshot({ path: OUT + '/round-03-print.png', fullPage: true })

// ⑥ 复原:回到屏幕态,不保存直接离开(新增未保存会自动撤回)
await page.cdp('Emulation.setEmulatedMedia', { media: '' })
await page.evaluate(() => document.body.classList.remove('approval-printing'))
await page.goto('about:blank')
await page.waitForTimeout(2500)
await task.finish({ keep: [] })
