// 2026-12-03 检验报告(QC_INSP_REC)长文本换行 / 打印 复现探针
// 只读:打开 5173 的检验数据记录面板,量「检验方法 / 检测标准」等格子的渲染事实,截图取证。
const OUT = 'D:/workspace/yinjia/_scratch/ego-qc-rec-print-20261203'

const task = await taskSpace('qc-insp-rec-print-20261203')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/QC_INSP_REC', { timeout: 60000 })
await page.waitForTimeout(5000)

const loggedIn = await page.evaluate(() => !!document.querySelector('.leftnav'))
if (!loggedIn) {
  await page.evaluate(() => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v)
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const ins = [...document.querySelectorAll('input')]
    const acc = ins.find((i) => (i.placeholder || '').includes('账号'))
    const pwd = ins.find((i) => (i.placeholder || '').includes('密码'))
    if (acc) setVal(acc, 'admin')
    if (pwd) setVal(pwd, '123456')
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(9000)
  await page.goto('http://localhost:5173/#/panelx/list/QC_INSP_REC', { timeout: 60000 })
  await page.waitForTimeout(5000)
}

// 若左栏单据选择器有该单号,点进去(只切显示,不改数据)
const picked = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.doc-select-rail .rail-row, .doc-select-rail [class*=row]')]
  const hit = rows.find((el) => (el.textContent || '').includes('JI-2026-12-0004'))
  if (hit) { hit.click(); return true }
  return false
})
if (picked) await page.waitForTimeout(2500)

const info = await page.evaluate(() => {
  const q = (s, root = document) => root.querySelector(s)
  const sheet = q('.qc-rec-sheet')
  const rows = [...document.querySelectorAll('.qc-rec-sheet .qr-table tbody tr')]
  const cellInfo = (td) => {
    if (!td) return null
    const inp = td.querySelector('.el-input__inner')
    const ta = td.querySelector('.el-textarea__inner')
    const ctl = inp || ta
    const cs = ctl ? getComputedStyle(ctl) : null
    return {
      class: td.className,
      text: (td.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 120),
      value: ctl ? (ctl.value || '').slice(0, 60) : null,
      tag: ctl ? ctl.tagName : null,
      whiteSpace: cs ? cs.whiteSpace : null,
      overflow: cs ? cs.overflow : null,
      wrap: cs ? cs.textOverflow : null,
      inputScrollW: ctl ? ctl.scrollWidth : null,
      inputClientW: ctl ? ctl.clientWidth : null,
      tdW: Math.round(td.getBoundingClientRect().width),
      tdH: Math.round(td.getBoundingClientRect().height),
    }
  }
  const result = rows.map((tr) => {
    const tds = [...tr.children]
    return {
      item: cellInfo(tds[0]),
      std: cellInfo(tds[1]),
      method: cellInfo(tds[2]),
      judge: cellInfo(tds[tds.length - 1]),
    }
  })
  const table = q('.qc-rec-sheet .qr-table')
  const scroll = q('.qc-rec-sheet .qr-table-scroll')
  return {
    hash: location.hash,
    hasSheet: !!sheet,
    docNo: (q('.qr-doclink')?.textContent || '').replace(/\s+/g, ' ').trim(),
    sheetW: sheet ? Math.round(sheet.getBoundingClientRect().width) : 0,
    tableW: table ? Math.round(table.getBoundingClientRect().width) : 0,
    tableScrollW: scroll ? scroll.scrollWidth : 0,
    tableClientW: scroll ? scroll.clientWidth : 0,
    rowCount: rows.length,
    rows: result,
  }
})
console.log(JSON.stringify(info, null, 2))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) {
    await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  }
  await page.waitForTimeout(500)
} catch (e) {
  console.log('restore skip: ' + e.message)
}
await page.screenshot({ path: OUT + '/round-01.png', fullPage: true })
await task.finish({ keep: [] })
