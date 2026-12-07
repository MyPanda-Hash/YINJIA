const task = await taskSpace('yj-occ-col-20261212')
const page = task.page('p1')
const txt = (s) => String(s || '').replace(/\s+/g, ' ').trim()

await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const box = [...document.querySelectorAll('.el-dialog')].find((d) => (d.textContent || '').includes('切换账套'))
  if (!box) return
  const inp = box.querySelector('input')
  if (inp) setVal(inp, '123456')
  const btn = [...box.querySelectorAll('button')].find((b) => (b.textContent || '').includes('切换并重新登录'))
  if (btn) btn.click()
})
await page.waitForTimeout(9000)
const cur = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const el = [...document.querySelectorAll('*')].find((x) => x.children.length === 0 && /测试库|^YINJIA-MES$/.test(txt(x)))
  return { factory: el ? txt(el) : '(未找到)', hash: location.hash }
})
console.log(JSON.stringify(cur))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/yj-occ-col-20261212/round-11-switched.png' })
