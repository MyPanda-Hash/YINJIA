/**
 * round-18.mjs — 查清「翻到第 2 页后表格突然变宽 900px」是哪个格的锅(2026-12-02)
 * 只读诊断:逐列量宽 + 找最长的单元格文本/标题。
 */
const task = await taskSpace('rail-expand-po-20261202')
const page = task.page('p1')
const OUT = 'C:/Users/Lenovo/ego/rail-expand-po-20261202'

await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1155, height: 600, deviceScaleFactor: 1, mobile: false })
await page.waitForTimeout(600)
await page.goto('http://localhost:5173/?mobile=0#/panelx/list/QC_INSP', { timeout: 40000 })
await page.waitForTimeout(4000)
const atLogin = await page.evaluate(() => !!document.querySelector('input[placeholder*="密码"]'))
console.log('at login =', atLogin)
if (atLogin) {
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
  await page.waitForTimeout(700)
  const needFactory = await page.evaluate(() => (document.body.innerText || '').includes('请选择登录工厂'))
  if (needFactory) {
    await page.click('.el-select')
    await page.waitForTimeout(700)
    await page.click('.el-select-dropdown__item')
    await page.waitForTimeout(400)
  }
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(6500)
  await page.goto('http://localhost:5173/?mobile=0#/panelx/list/QC_INSP', { timeout: 40000 })
  await page.waitForTimeout(4500)
}
try {
  await page.waitForFunction(() => {
    const rail = document.querySelector('.doc-select-rail')
    const rows = rail ? rail.querySelectorAll('.dsr-grid tbody tr') : []
    return rows.length > 0 && !(rows.length === 1 && (rows[0].textContent || '').includes('暂无数据'))
  }, undefined, { timeout: 20000 })
} catch { console.log('rows 未就绪') }

const dump = async (label) => {
  const m = await page.evaluate(() => {
    const rail = document.querySelector('.doc-select-rail')
    const grid = rail.querySelector('.dsr-grid')
    const table = rail.querySelector('.dsr-grid table')
    const heads = [...table.querySelectorAll('thead th')].map((th) => ({ label: (th.textContent || '').trim(), w: Math.round(th.getBoundingClientRect().width) }))
    // 每列最大内容(文本长度)与最宽单元格
    const rows = [...table.querySelectorAll('tbody tr')]
    const perCol = heads.map((h, ci) => {
      let widest = 0, sample = ''
      for (const tr of rows) {
        const td = tr.querySelectorAll('td')[ci]
        if (!td) continue
        const w = Math.round(td.getBoundingClientRect().width)
        if (w > widest) { widest = w; sample = (td.textContent || '').trim().slice(0, 28) }
      }
      return { label: h.label, headerW: h.w, widestCell: widest, sample }
    })
    return {
      railW: Math.round(rail.getBoundingClientRect().width),
      tableW: Math.round(table.getBoundingClientRect().width),
      grid: { client: grid.clientWidth, scroll: grid.scrollWidth },
      heads, perCol,
    }
  })
  console.log(`=== ${label} ===`)
  console.log(JSON.stringify(m, null, 2))
  return m
}

await dump('第 1 页')
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.drp .drp-btn')].find((b) => b.getAttribute('title') === '下一页')
  if (btn) btn.click()
})
await page.waitForTimeout(2600)
await dump('第 2 页')
await page.screenshot({ path: `${OUT}/round-18-insp-page2.png` })

await page.cdp('Emulation.clearDeviceMetricsOverride')
await task.finish({ keep: [] })
