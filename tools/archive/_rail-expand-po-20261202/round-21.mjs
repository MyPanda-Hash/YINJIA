/**
 * round-21.mjs — 查清 8090(正式库)来料检验单左栏到底哪几列把表撑到 752px(2026-12-02)
 * 只读:逐列量宽 + 取该列最长单元格文本;再量面板区总宽(判断栏宽上限还能不能放)。
 */
const task = await taskSpace('rail-expand-po-20261202')
const page = task.page('p1')
const OUT = 'C:/Users/Lenovo/ego/rail-expand-po-20261202'

await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1155, height: 600, deviceScaleFactor: 1, mobile: false })
await page.waitForTimeout(500)
await page.goto('http://127.0.0.1:8090/?mobile=0#/panelx/list/QC_INSP', { timeout: 40000 })
await page.waitForTimeout(4000)
if (await page.evaluate(() => !!document.querySelector('input[placeholder*="密码"]'))) {
  await page.evaluate(() => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const ins = [...document.querySelectorAll('input')]
    const acc = ins.find((i) => (i.placeholder || '').includes('账号'))
    const pwd = ins.find((i) => (i.placeholder || '').includes('密码'))
    if (acc) setVal(acc, 'admin')
    if (pwd) setVal(pwd, '123456')
  })
  await page.waitForTimeout(800)
  const items = await page.evaluate(() => {
    document.querySelector('.el-select')?.click()
    return true
  })
  await page.waitForTimeout(900)
  await page.evaluate(() => {
    const list = [...document.querySelectorAll('.el-select-dropdown__item')]
    const formal = list.find((i) => /YINJIA-MES/.test(i.textContent || '') && !/测试/.test(i.textContent || ''))
    ;(formal || list[0])?.click()
  })
  await page.waitForTimeout(500)
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(6500)
  await page.goto('http://127.0.0.1:8090/?mobile=0#/panelx/list/QC_INSP', { timeout: 40000 })
  await page.waitForTimeout(4500)
}
try {
  await page.waitForFunction(() => {
    const rail = document.querySelector('.doc-select-rail')
    const rows = rail ? rail.querySelectorAll('.dsr-grid tbody tr') : []
    return rows.length > 0 && !(rows.length === 1 && (rows[0].textContent || '').includes('暂无数据'))
  }, undefined, { timeout: 25000 })
} catch { console.log('rows 未就绪') }

const m = await page.evaluate(() => {
  const rail = document.querySelector('.doc-select-rail')
  const grid = rail.querySelector('.dsr-grid')
  const table = rail.querySelector('.dsr-grid table')
  const ths = [...table.querySelectorAll('thead th')]
  const rows = [...table.querySelectorAll('tbody tr')]
  const perCol = ths.map((th, ci) => {
    const texts = rows.map((tr) => (tr.querySelectorAll('td')[ci]?.textContent || '').trim()).filter(Boolean)
    texts.sort((a, b) => b.length - a.length)
    return {
      label: (th.textContent || '').trim(),
      width: Math.round(th.getBoundingClientRect().width),
      longest: texts[0] || '',
      longestLen: (texts[0] || '').length,
    }
  })
  // 面板区总宽(左栏 + 右侧单据)
  const railRect = rail.getBoundingClientRect()
  const main = document.querySelector('.doc-rail-main') || document.querySelector('.approval-layout')
  const mainRect = main?.getBoundingClientRect()
  return {
    viewport: { w: window.innerWidth, h: window.innerHeight },
    railW: Math.round(railRect.width),
    cap: Math.round(window.innerWidth * 0.62),
    tableW: Math.round(table.getBoundingClientRect().width),
    overflowX: Math.round(grid.scrollWidth - grid.clientWidth),
    panelArea: mainRect ? Math.round(mainRect.width) : null,
    sheetLeft: mainRect ? Math.round(mainRect.left) : null,
    perCol,
    sum: perCol.reduce((s, c) => s + c.width, 0),
  }
})
console.log(JSON.stringify(m, null, 2))
await page.screenshot({ path: `${OUT}/round-21-insp-8090.png` })
await page.cdp('Emulation.clearDeviceMetricsOverride')
await task.finish({ keep: [] })
