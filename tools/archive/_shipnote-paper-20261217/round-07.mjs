const task = await useTaskSpace('shipnote-print-20261217')
const page = task.page('p1')
// 重新打开「打印」下拉 → 出货单
await page.mouse.click(916, 125, { label: '打开打印下拉' })
await page.waitForTimeout(500)
await page.mouse.click(885, 212, { label: '点击出货单' })
await page.waitForTimeout(1200)
const reopen = await page.evaluate(() => ({
  pref: localStorage.getItem('yj.print.paper.default'),
  selectText: (document.querySelector('.el-dialog .el-select')?.innerText || '').trim(),
  activeDirection: [...document.querySelectorAll('.el-dialog .el-radio-button')].find((r) => r.className.includes('is-active'))?.innerText?.trim(),
}))
console.log('reopen:', JSON.stringify(reopen))
// 选回「自动(跟随打印机)」
await page.evaluate(() => { document.querySelector('.el-dialog .el-select')?.click() })
await page.waitForTimeout(500)
await page.evaluate(() => {
  const it = [...document.querySelectorAll('.el-select-dropdown__item')].find((el) => (el.innerText || '').includes('自动(跟随打印机)'))
  it?.click()
})
await page.waitForTimeout(400)
// 选「横向」(autoL)
await page.evaluate(() => {
  const r = [...document.querySelectorAll('.el-dialog .el-radio-button')].find((el) => (el.innerText || '').trim() === '横向')
  r?.click()
})
await page.waitForTimeout(400)
const state1 = await page.evaluate(() => ({
  pref: localStorage.getItem('yj.print.paper.default'),
  selectText: (document.querySelector('.el-dialog .el-select')?.innerText || '').trim(),
  activeDirection: [...document.querySelectorAll('.el-dialog .el-radio-button')].find((r) => r.className.includes('is-active'))?.innerText?.trim(),
}))
console.log('state1:', JSON.stringify(state1))
await page.evaluate(() => { window.__printCalled = 0; window.print = () => { window.__printCalled++ } })
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.el-dialog__footer button')].find((el) => (el.innerText || '').trim() === '打印')
  b?.click()
})
await page.waitForTimeout(900)
const out = await page.evaluate(() => {
  const host = document.getElementById('yj-print-host')
  return {
    called: window.__printCalled,
    firstStyle: host?.querySelector('style')?.textContent?.slice(0, 110) || '',
    paperRule: document.getElementById('yj-print-paper')?.textContent || '',
    pref: localStorage.getItem('yj.print.paper.default'),
    dialogGone: ![...document.querySelectorAll('.el-dialog')].some((d) => (d.innerText || '').includes('出货单')),
  }
})
console.log('out:', JSON.stringify(out, null, 2))
