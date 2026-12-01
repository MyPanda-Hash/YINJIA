// round-02:登录(正式库) → 采购订单列表 → 打开「合单生单」选单弹窗
const task = await taskSpace('merge-pick-kdqty-20261202')
const page = task.page('p1')

async function restore() {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await page.waitForTimeout(300)
  } catch (e) { console.log('restore skip: ' + e.message) }
}

await page.goto('http://localhost:5173/#/login', { timeout: 60000 })
await page.waitForTimeout(3000)

// 登录工厂要选**正式库**(YJ):测试库 HSDZ_MES_TEST 一行金蝶执行量都没有,验不了这列
const factory = await page.evaluate(() => {
  const cur = document.querySelector('.el-select__selected-item, .el-select__placeholder, .el-select input')
  return (cur?.textContent || cur?.value || '').trim()
})
console.log('current factory text: ' + JSON.stringify(factory))

await page.click('.el-select', { label: '选登录工厂' }).catch(async () => {
  await page.click('input[placeholder*="请选择"]', { label: '选登录工厂' })
})
await page.waitForTimeout(800)
const opts = await page.evaluate(() => [...document.querySelectorAll('.el-select-dropdown__item')].map((e) => (e.textContent || '').trim()))
console.log('factory options: ' + JSON.stringify(opts))
// 选第一个不含「测试」的(YINJIA-MES 正式库);选项文本里若带「测试库」就跳过
const idx = opts.findIndex((t) => t && !t.includes('测试'))
console.log('pick index: ' + idx)
await page.evaluate((i) => {
  const list = [...document.querySelectorAll('.el-select-dropdown__item')]
  const el = list[i]
  if (el) el.click()
}, idx)
await page.waitForTimeout(500)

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
console.log('after login hash: ' + (await page.evaluate(() => location.hash)))

await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 60000 })
await page.waitForTimeout(6000)
await restore()
const state = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    hash: location.hash,
    factory: txt(document.querySelector('.topbar-factory, .brand, .tb-factory') || {}),
    btns: [...document.querySelectorAll('button')].map(txt).filter(Boolean).slice(0, 80),
    rows: [...document.querySelectorAll('.el-table__body tbody tr')].length,
  }
})
console.log(JSON.stringify(state, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-kdqty-20261202/round-02.png' })
console.log('shot saved')
