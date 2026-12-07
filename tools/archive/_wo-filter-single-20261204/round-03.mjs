const task = await taskSpace('wo-filter-single-20261204')
const pages = await task.pages()
console.log('pages:', pages.map((p) => p.label).join(','))
const page = pages[0] || (await task.newPage())
await page.goto('http://localhost:5173/#/prod/plan/workOrderList', { timeout: 40000 })
await page.waitForTimeout(5000)

const needLogin = await page.evaluate(() => !!document.querySelector('input[placeholder*="账号"], input[placeholder*="密码"]'))
if (needLogin) {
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
  await page.waitForTimeout(6000)
  await page.goto('http://localhost:5173/#/prod/plan/workOrderList', { timeout: 40000 })
  await page.waitForTimeout(5000)
}

await page.click('.wol-filter-btn', { label: '打开筛选' })
await page.waitForTimeout(900)

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) {
  console.log('restore skip: ' + e.message)
}
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-filter-single-20261204/round-05-full.png' })

const popRect = await page.evaluate(() => {
  const el = document.querySelector('.wol-filter-pop')
  const r = el.getBoundingClientRect()
  return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]
})
console.log('popRect:', JSON.stringify(popRect))

// 逐项点,记录按钮文案 / 当前结果 / 表体行数 / 表内 生产状态 列取值
const read = () => page.evaluate(() => {
  const head = [...document.querySelectorAll('.wol-table thead th')].map((th) => (th.innerText || '').trim())
  const idx = head.lastIndexOf('生产状态')
  const rows = [...document.querySelectorAll('.wol-table .el-table__body tbody tr.el-table__row')]
  return {
    btn: (document.querySelector('.wol-filter-btn') || {}).innerText.replace(/\s+/g, ' ').trim(),
    hit: (document.querySelector('.wol-filter-hit') || {}).innerText,
    rows: rows.length,
    states: rows.map((tr) => ((tr.querySelectorAll('td')[idx] || {}).innerText || '').trim()),
    statusHead: idx,
  }
})
console.log('初始 →', JSON.stringify(await read()))
for (const t of ['未完工', '已完工', '已排产', '未排产', '全部']) {
  await page.evaluate((label) => {
    const b = [...document.querySelectorAll('.wol-filter-pop .el-radio-button__inner')].find((x) => (x.textContent || '').trim() === label)
    if (b) b.click()
  }, t)
  await page.waitForTimeout(700)
  console.log(t + ' →', JSON.stringify(await read()))
  if (t === '未完工') {
    try {
      const w = await page.cdp('Browser.getWindowForTarget', {})
      if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
      await page.waitForTimeout(300)
    } catch (e) {}
    await page.screenshot({ path: 'C:/Users/vigna/ego/wo-filter-single-20261204/round-06-picked.png' })
  }
}
