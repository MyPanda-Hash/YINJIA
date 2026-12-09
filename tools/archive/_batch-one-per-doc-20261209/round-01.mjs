// round-01:登录(YJ_TEST 测试库)→ 采购订单 → 打开「打印材料码」弹窗,取批次号输入框与行上号
const task = await taskSpace('po-label-batch-one-20261209')
const page = task.page('p1')

await page.goto('http://localhost:5173/', { timeout: 30000 })
await page.waitForTimeout(3500)

const st = await page.evaluate(() => ({
  hash: location.hash,
  hasLogin: !!document.querySelector('input[placeholder*="账号"]'),
  title: document.title,
}))
console.log('state:', JSON.stringify(st))

if (st.hasLogin) {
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
  })
  await page.waitForTimeout(400)
  // 登录工厂选 YJ_TEST(测试库):点开下拉,选含「测试」的那项
  const pickedFactory = await page.evaluate(() => {
    const box = [...document.querySelectorAll('.el-select, .factory-select, [class*="factory"]')].find((el) =>
      /登录工厂|工厂/.test(el.textContent || ''))
    ;(box?.querySelector('.el-select__wrapper, .el-input__inner, .el-input') || box)?.click?.()
    return !!box
  })
  await page.waitForTimeout(800)
  const opt = await page.evaluate(() => {
    const items = [...document.querySelectorAll('.el-select-dropdown__item')]
    const t = items.find((el) => /测试/.test(el.textContent || ''))
    if (t) t.click()
    return { items: items.map((el) => (el.textContent || '').trim()), hit: t ? (t.textContent || '').trim() : '' }
  })
  console.log('factory:', pickedFactory, JSON.stringify(opt))
  await page.waitForTimeout(500)
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => /进入系统|登\s*录/.test(b.textContent || ''))
    if (btn) btn.click()
  })
  await page.waitForTimeout(5000)
}

const after = await page.evaluate(() => ({
  hash: location.hash,
  factory: [...document.querySelectorAll('*')].filter((e) => e.children.length === 0 && /测试/.test(e.textContent || '')).slice(0, 3).map((e) => (e.textContent || '').trim()),
  logged: /我的桌面|研发管理|智能供应链/.test(document.body.innerText || ''),
}))
console.log('after login:', JSON.stringify(after))

await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 30000 })
await page.waitForTimeout(6000)
const panel = await page.evaluate(() => ({
  hash: location.hash,
  docNo: (document.querySelector('.doc-chip')?.textContent || '').replace(/\s+/g, ' ').trim(),
  groups: [...document.querySelectorAll('.tb-main .act-name')].map((e) => (e.textContent || '').trim()),
  carets: document.querySelectorAll('.tb-caret').length,
  rows: document.querySelectorAll('.el-table__body tr').length,
}))
console.log('panel:', JSON.stringify(panel, null, 1))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch {}
await page.screenshot({ path: 'C:/Users/Lenovo/ego/po-label-batch-one-20261209/round-01.png' })
