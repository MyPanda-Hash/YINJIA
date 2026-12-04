// round-01: 打开手机端「工序报工」,用 4 道工序的工单 GD-2026-10-0228(测试账套)看页面状态
const task = await taskSpace('mobile-report-4ops-20261204')
const page = task.page('p1')

async function shot(p, path) {
  try {
    const w = await p.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await p.waitForTimeout(300)
  } catch (e) { console.log('restore skip: ' + e.message) }
  await p.screenshot({ path })
}

await page.goto('http://localhost:5173/#/panelx/list/MOBILE_REPORT', { timeout: 30000 })
await page.waitForTimeout(3500)
console.log('URL1: ' + (await page.url()))

const atLogin = await page.evaluate(() => !!document.querySelector('input[placeholder*="账号"], input[placeholder*="密码"]'))
console.log('atLogin: ' + atLogin)

if (atLogin) {
  await page.evaluate(() => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const ins = [...document.querySelectorAll('input')]
    setVal(ins.find((i) => (i.placeholder || '').includes('账号')), 'admin')
    setVal(ins.find((i) => (i.placeholder || '').includes('密码')), '123456')
  })
  // 选登录工厂 YJ_TEST(测试账套)
  await page.click('text=请选择登录工厂')
  await page.waitForTimeout(800)
  const opts = await page.evaluate(() => [...document.querySelectorAll('.el-select-dropdown__item')].map((e) => e.textContent.trim()))
  console.log('factory options: ' + JSON.stringify(opts))
  const test = opts.findIndex((t) => t.includes('测试'))
  if (test >= 0) {
    await page.evaluate((idx) => {
      const items = [...document.querySelectorAll('.el-select-dropdown__item')]
      if (items[idx]) items[idx].click()
    }, test)
  }
  await page.waitForTimeout(400)
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(4000)
  await page.goto('http://localhost:5173/#/panelx/list/MOBILE_REPORT', { timeout: 30000 })
  await page.waitForTimeout(3000)
  console.log('URL2: ' + (await page.url()))
}

// 输入工单号(4 道工序:成型→切炭→组装→装箱)
await page.evaluate(() => {
  const el = [...document.querySelectorAll('input')].find((i) => (i.placeholder || '').includes('工单'))
  if (!el) return 'no input'
  const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  s.call(el, 'GD-2026-10-0228'); el.dispatchEvent(new Event('input', { bubbles: true }))
  return 'ok'
})
await page.waitForTimeout(500)
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '查询')
  if (btn) btn.click()
})
await page.waitForTimeout(4000)

const state = await page.evaluate(() => {
  const txt = (el) => (el ? (el.textContent || '').replace(/\s+/g, ' ').trim() : '')
  const cards = [...document.querySelectorAll('.mp-op')].map((el) => ({
    text: txt(el),
    active: el.classList.contains('is-active'),
  }))
  const qty = document.querySelector('.mp-qty input')
  const submit = [...document.querySelectorAll('button')].find((b) => txt(b) === '提交报工')
  return {
    hash: location.hash,
    woLine: txt(document.querySelector('.mp-wo-no')),
    route: [...document.querySelectorAll('.mp-kv')].map((e) => txt(e)).filter((t) => t.includes('工艺路线') || t.includes('排产')),
    cards,
    qty: qty ? qty.value : null,
    submitDisabled: submit ? submit.disabled : null,
    err: txt(document.querySelector('.mp-err')),
    warn: txt(document.querySelector('.mp-warn')),
    factory: txt(document.querySelector('.mp-base')),
  }
})
console.log(JSON.stringify(state, null, 2))
await shot(page, 'D:/workspace/yinjia/_scratch/ego-report4/round-01.png')
console.log('done')
