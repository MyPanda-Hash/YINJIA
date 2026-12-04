// 打包版 8090 复核:生产工单进入不预填日期范围
const task = await taskSpace('wo-no-default-range-20261204')
const page = await task.newPage()
await page.goto('http://127.0.0.1:8090/#/prod/plan/workOrderList', { timeout: 45000 })
await page.waitForTimeout(8000)

if (await page.evaluate(() => !!document.querySelector('input[placeholder*="密码"]'))) {
  console.log('会话过期,自动登录(登录工厂默认)')
  await page.evaluate(() => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const ins = [...document.querySelectorAll('input')]
    setVal(ins.find((i) => (i.placeholder || '').includes('账号')), 'admin')
    setVal(ins.find((i) => (i.placeholder || '').includes('密码')), '123456')
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(6000)
  await page.goto('http://127.0.0.1:8090/#/prod/plan/workOrderList', { timeout: 45000 })
  await page.waitForTimeout(9000)
}

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }

const info = await page.evaluate(() => {
  const q = document.querySelector('.wol-query')
  const inputs = q ? [...q.querySelectorAll('.el-date-editor input')].map((i) => i.value) : []
  return {
    hash: location.hash,
    chunk: [...document.querySelectorAll('script[src]')].map((s) => s.getAttribute('src')).filter((s) => /index-/.test(s || '')),
    dateInputs: inputs,
    count: (document.querySelector('.wol-count')?.textContent || '').replace(/\s+/g, ' ').trim(),
    rows: document.querySelectorAll('.el-table__body-wrapper tbody tr').length,
    loaded: (document.querySelector('.wol-more, .wol-load-tip, .wol-load-more')?.textContent || '').replace(/\s+/g, ' ').trim(),
  }
})
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-no-default-range-20261204/round-08-8090.png' })
await task.finish({ keep: [] })

