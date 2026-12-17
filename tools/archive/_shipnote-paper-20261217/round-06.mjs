const task = await useTaskSpace('shipnote-print-20261217')
const page = task.page('p1')
// 选纸型:打开下拉 → 选 241×140 联单
await page.evaluate(() => {
  const sel = document.querySelector('.el-dialog .el-select .el-select__wrapper, .el-dialog .el-select')
  sel?.click()
})
await page.waitForTimeout(500)
const opts = await page.evaluate(() => [...document.querySelectorAll('.el-select-dropdown__item')].map((el) => (el.innerText || '').trim()))
console.log('options:', JSON.stringify(opts))
await page.evaluate(() => {
  const it = [...document.querySelectorAll('.el-select-dropdown__item')].find((el) => (el.innerText || '').includes('241×140'))
  it?.click()
})
await page.waitForTimeout(500)
// 选方向:横向
await page.evaluate(() => {
  const r = [...document.querySelectorAll('.el-dialog .el-radio-button')].find((el) => (el.innerText || '').trim() === '横向')
  r?.click()
})
await page.waitForTimeout(400)
const state1 = await page.evaluate(() => ({
  pref: localStorage.getItem('yj.print.paper.default'),
  radios: [...document.querySelectorAll('.el-dialog .el-radio-button')].map((r) => ({ text: (r.innerText || '').trim(), active: r.className.includes('is-active') })),
  selectText: (document.querySelector('.el-dialog .el-select')?.innerText || '').trim(),
}))
console.log('state1:', JSON.stringify(state1, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/shipnote-print-20261217/round-06-pick.png' })
// 拦 window.print,点打印,检查打印层
await page.evaluate(() => { window.__printCalled = 0; window.print = () => { window.__printCalled++ } })
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.el-dialog__footer button')].find((el) => (el.innerText || '').trim() === '打印')
  b?.click()
})
await page.waitForTimeout(900)
const out = await page.evaluate(() => {
  const host = document.getElementById('yj-print-host')
  const ps = document.getElementById('yj-print-paper')
  return {
    called: window.__printCalled,
    hostExists: !!host,
    firstStyle: host?.querySelector('style')?.textContent?.slice(0, 130) || '',
    paperRule: ps?.textContent || '',
    pref: localStorage.getItem('yj.print.paper.default'),
    dialogGone: ![...document.querySelectorAll('.el-dialog')].some((d) => (d.innerText || '').includes('出货单')),
  }
})
console.log('out:', JSON.stringify(out, null, 2))
