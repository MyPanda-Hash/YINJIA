// round-22: 用顶栏「工厂」下拉切到测试库（FactorySwitchDialog 需密码）
const task = await taskSpace('selfmade-fullflow-20261205')
const page = task.page('p1')
const out = (o) => console.log(JSON.stringify(o, null, 2))
await page.goto('http://localhost:5173/#/dashboard', { timeout: 60000 })
await page.waitForTimeout(3500)

const before = await page.evaluate(() => (document.querySelector('.factory:not(.locale-switch)')?.innerText || '').trim())
out({ before })

// 打开工厂下拉
await page.evaluate(() => {
  const f = document.querySelector('.factory:not(.locale-switch)')
  if (!f) return
  const w = f.querySelector('.el-dropdown__caret-button') || f
  w.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
  w.dispatchEvent(new MouseEvent('click', { bubbles: true }))
})
await page.waitForTimeout(900)

const items = await page.evaluate(() => [...document.querySelectorAll('.el-dropdown-menu__item')].map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim()))
out({ items })

const picked = await page.evaluate(() => {
  const it = [...document.querySelectorAll('.el-dropdown-menu__item')].find((x) => (x.textContent || '').includes('测试库'))
  if (it) { it.dispatchEvent(new MouseEvent('click', { bubbles: true })); return true }
  return false
})
out({ picked })
await page.waitForTimeout(1500)

const dlg = await page.evaluate(() => {
  const d = [...document.querySelectorAll('.el-dialog')].find((x) => x.offsetParent !== null)
  return d ? { text: (d.innerText || '').replace(/\s+/g, ' ').slice(0, 200), inputs: d.querySelectorAll('input').length } : null
})
out({ dialog: dlg })
if (dlg && dlg.inputs) {
  await page.evaluate(() => {
    const d = [...document.querySelectorAll('.el-dialog')].find((x) => x.offsetParent !== null)
    const inp = d.querySelector('input[type=password]')
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(inp, '123456')
    inp.dispatchEvent(new Event('input', { bubbles: true }))
    inp.dispatchEvent(new Event('change', { bubbles: true }))
    const b = [...d.querySelectorAll('button')].find((x) => (x.textContent || '').includes('切换并重新登录'))
    if (b) b.click()
  })
  await page.waitForTimeout(7000)
}
const after = await page.evaluate(() => ({
  hash: location.hash,
  factory: (document.querySelector('.factory:not(.locale-switch)')?.innerText || '').trim(),
}))
out({ after })
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfmade-fullflow-20261205/round-22-switched.png', fullPage: false })
task.finish({ keep: [] })
