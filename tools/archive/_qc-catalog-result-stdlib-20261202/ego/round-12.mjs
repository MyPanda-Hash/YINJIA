// 轮 12:8090 打包版(前端在 jar 里)同样生效 —— 用户可能直接开 8090
const task = await taskSpace('qc-catalog-result-20261202')
const page = task.page('p1')
const out = { steps: [] }
const shot = (n) => `C:/Users/Lenovo/ego/qc-catalog-result-20261202/${n}.png`
async function normalWindow() {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await page.waitForTimeout(300)
  } catch (e) { out.steps.push('restore skip:' + e.message) }
}

await page.goto('http://127.0.0.1:8090/#/panelx/list/QC_CATALOG', { timeout: 40000 })
await page.waitForTimeout(4000)
await normalWindow()
const login = await page.evaluate(() => /进入系统/.test(document.body.innerText || ''))
if (login) {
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
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(5000)
  await page.goto('http://127.0.0.1:8090/#/panelx/list/QC_CATALOG', { timeout: 40000 })
  await page.waitForTimeout(4000)
  await normalWindow()
}
out.table = await page.evaluate(() => ({
  hash: location.hash,
  sheet: !!document.querySelector('.catalog-sheet'),
  rows: document.querySelectorAll('.cs-table tbody tr').length,
}))
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.cs-act')].find((b) => (b.textContent || '').includes('完成检验'))
  if (btn) btn.click()
})
await page.waitForTimeout(1500)
const box = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => (d.textContent || '').includes('完成检验'))
  if (!dlg) return null
  const wrap = dlg.querySelector('.el-select__wrapper')
  if (!wrap) return null
  const r = wrap.getBoundingClientRect()
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
})
if (box) await page.mouse.click(box.x, box.y)
await page.waitForTimeout(1000)
out.dialog = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => (d.textContent || '').includes('完成检验'))
  const lists = [...document.querySelectorAll('.el-select-dropdown')].filter((l) => l.offsetParent !== null)
  return {
    label: dlg ? (dlg.querySelector('.cs-dlg-label') || {}).textContent : '',
    libBtn: dlg ? (dlg.querySelector('.cs-lib-btn') || {}).textContent : '',
    options: [...lists.flatMap((l) => [...l.querySelectorAll('.el-select-dropdown__item')])].map((i) => (i.textContent || '').trim()),
  }
})
await normalWindow()
await page.screenshot({ path: shot('r12-01-8090-dialog.png') })
// 收尾:关掉弹窗
await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => (d.textContent || '').includes('完成检验'))
  const btn = dlg && [...dlg.querySelectorAll('button')].find((b) => (b.textContent || '').includes('取消'))
  if (btn) btn.click()
})
await page.waitForTimeout(500)
console.log(JSON.stringify(out, null, 2))
await task.finish({ keep: [] })
