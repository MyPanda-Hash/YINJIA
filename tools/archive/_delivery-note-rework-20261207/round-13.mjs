const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
await page.evaluate(() => {
  const opt = [...document.querySelectorAll('.el-select-dropdown__item')].find((e) => (e.textContent || '').includes('测试库'))
  if (opt) opt.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
})
await page.waitForTimeout(400)
await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const ins = [...document.querySelectorAll('input')]
  setVal(ins.find((i) => (i.placeholder || '').includes('登录账号')), 'admin')
  setVal(ins.find((i) => (i.placeholder || '').includes('登录密码')), '123456')
  const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
  if (btn) btn.click()
})
await page.waitForTimeout(6000)
await page.goto('http://36.140.66.163:8090/?_r=' + Date.now() + '#/panelx/list/PU_ORDER', { timeout: 30000 })
await page.waitForTimeout(6000)
const state = await page.evaluate(() => ({ hash: location.hash, top: (document.body.innerText || '').slice(0, 180) }))
console.log('state', JSON.stringify(state))
// 打印 caret → 合单送货单
await page.evaluate(() => {
  const g = [...document.querySelectorAll('.tb-group')].find((x) => (x.textContent || '').includes('打印'))
  g?.querySelector('.tb-caret')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
})
await page.waitForTimeout(700)
await page.evaluate(() => {
  const it = [...document.querySelectorAll('.ctx-item')].find((x) => (x.textContent || '').trim() === '合单送货单')
  it?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
})
await page.waitForTimeout(2500)
const pick = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent && (d.querySelector('.el-dialog__title')?.textContent || '').includes('合单送货单'))
  const headers = dlg ? [...dlg.querySelectorAll('.el-table__header th')].map((th) => (th.textContent || '').replace(/\s+/g, ' ').trim()) : []
  return { title: dlg?.querySelector('.el-dialog__title')?.textContent, headers, hasKw: !!dlg?.querySelector('input[placeholder*="关键字"]'), text: (dlg?.innerText || '').slice(0, 260) }
})
console.log('pick', JSON.stringify(pick))
