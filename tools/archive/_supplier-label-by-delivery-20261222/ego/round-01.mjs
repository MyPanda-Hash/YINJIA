const task = await createTaskSpace('supplier-label-by-delivery-20261222')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/SUPPLIER_PU_ORDER?docNo=PO-2026-11-0012', { timeout: 30000 })
await page.waitForTimeout(4000)
if ((await page.url()).includes('/login')) {
  await page.evaluate(() => {
    const setVal = (el, v) => {
      if (!el) return
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const ins = [...document.querySelectorAll('input')]
    setVal(ins.find((i) => (i.placeholder || '').includes('账号')), 'admin')
    setVal(ins.find((i) => (i.placeholder || '').includes('密码')), '123456')
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(3000)
  await page.goto('http://127.0.0.1:8090/#/panelx/list/SUPPLIER_PU_ORDER?docNo=PO-2026-11-0012', { timeout: 30000 })
  await page.waitForTimeout(5000)
}
const info = await page.evaluate(() => ({
  hash: location.hash,
  title: document.title,
  factory: localStorage.getItem('mes_factory'),
  chips: [...document.querySelectorAll('.tools .doc-chip, .tools .doc-status')].map((x) => (x.textContent || '').trim()),
  buttons: [...document.querySelectorAll('.tools button, .tools .tb-main, .tools .tb-caret, .tools .toolbar-query-btn')].map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 30),
}))
console.log(JSON.stringify(info, null, 2))
