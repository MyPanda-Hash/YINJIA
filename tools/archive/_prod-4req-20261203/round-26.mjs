const task = await taskSpace('yinjia-4req-20261203')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/login', { timeout: 30000 })
await page.evaluate(() => localStorage.clear())
await page.reload({ timeout: 30000 })
await page.waitForTimeout(4500)
// 登录工厂:第一个 el-select 是语言,第二个是工厂;点开后选「YINJIA-MES」(不是测试库)
const pos = await page.evaluate(() => {
  const el = document.querySelectorAll('.el-select')[1]
  const r = el.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }
})
await page.mouse.click(pos.x, pos.y, { label: '打开登录工厂' })
await page.waitForTimeout(1000)
const opt = await page.evaluate(() => {
  const o = [...document.querySelectorAll('.el-select-dropdown__item')].find((x) => (x.innerText || '').trim() === 'YINJIA-MES')
  if (!o) return null
  const r = o.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }
})
if (opt) await page.mouse.click(opt.x, opt.y, { label: '选正式库' })
await page.waitForTimeout(600)
await page.evaluate(() => {
  const setVal = (el, v) => { const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set; s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })) }
  const ins = [...document.querySelectorAll('input')]
  setVal(ins.find((i) => (i.placeholder || '').includes('登录账号')), 'admin')
  setVal(ins.find((i) => (i.placeholder || '').includes('登录密码')), '123456')
})
const btn = await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => (x.innerText || '').includes('进入系统'))
  const r = b.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }
})
await page.mouse.click(btn.x, btn.y, { label: '登录正式库' })
await page.waitForTimeout(7000)
console.log(await page.evaluate(() => ({ hash: location.hash, factory: localStorage.getItem('mes_factory'), body: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 120) })))
