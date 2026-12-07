const task = await taskSpace('yj-occ-col-20261212')
const page = task.page('p1')
const txt = (s) => String(s || '').replace(/\s+/g, ' ').trim()

// 1) 重新加载(应用刚换 jar 重启过)
await page.goto('http://36.140.66.163:8090/#/panelx/list/PU_ORDER', { timeout: 90000 })
await page.waitForTimeout(7000)

// 2) 掉登录就补登录
const needLogin = await page.evaluate(() => !!document.querySelector("input[placeholder*='账号']"))
if (needLogin) {
  await page.evaluate(() => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const ins = [...document.querySelectorAll('input')]
    const u = ins.find((i) => (i.placeholder || '').includes('账号'))
    const p = ins.find((i) => (i.placeholder || '').includes('密码'))
    if (u) setVal(u, 'admin')
    if (p) setVal(p, '123456')
    const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').includes('进入系统'))
    if (b) b.click()
  })
  await page.waitForTimeout(8000)
  await page.goto('http://36.140.66.163:8090/#/panelx/list/PU_ORDER', { timeout: 90000 })
  await page.waitForTimeout(6000)
}

// 3) 当前工厂 + 加载的入口 chunk
const env = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const el = [...document.querySelectorAll('*')].find((x) => x.children.length === 0 && /测试库|^YINJIA-MES$/.test(txt(x)))
  return {
    factory: el ? txt(el) : '(未找到)',
    chunks: performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /assets\/index-.*\.js/.test(n)),
  }
})
console.log(JSON.stringify(env))

// 4) 模糊搜索 + 选中订单
await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }))
  }
  const inp = [...document.querySelectorAll('input')].find((i) => (i.placeholder || '') === '模糊搜索')
  if (inp) setVal(inp, 'YJ-20261111-06')
})
await page.waitForTimeout(3500)

const railHit = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const rail = document.querySelector('.doc-select-rail')
  if (!rail) return { err: 'no rail' }
  const tr = [...rail.querySelectorAll('tr')].find((r) => txt(r).includes('YJ-20261111-06'))
  if (!tr) return { err: 'row not found', rows: [...rail.querySelectorAll('tr')].map((r) => txt(r).slice(0, 40)).slice(0, 5) }
  tr.click()
  return { ok: true }
})
console.log('rail=' + JSON.stringify(railHit))
await page.waitForTimeout(3500)

// 5) 打开「生单」对话框
const box = await page.evaluate(() => {
  const g = [...document.querySelectorAll('.tb-group')].find((x) => (x.textContent || '').replace(/\s+/g, '').startsWith('生单'))
  if (!g) return null
  const b = g.querySelector('.tb-main').getBoundingClientRect()
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
})
if (box) await page.mouse.click(box.x, box.y, { label: '打开分批送料' })
await page.waitForTimeout(4000)

const dlg = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const d = [...document.querySelectorAll('.el-dialog')].find((x) => (x.textContent || '').includes('分批送料'))
  if (!d) return { err: 'no dialog', titles: [...document.querySelectorAll('.el-dialog__title')].map((t) => txt(t)) }
  const tables = [...d.querySelectorAll('.el-table')]
  return {
    title: txt(d.querySelector('.el-dialog__title')),
    headers: tables.map((t) => [...t.querySelectorAll('.el-table__header th')].map((th) => txt(th))),
    rows: [...tables[0].querySelectorAll('.el-table__body-wrapper tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => txt(td))),
  }
})
console.log(JSON.stringify(dlg, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) {}
await page.screenshot({ path: 'C:/Users/Lenovo/ego/yj-occ-col-20261212/round-14-new-col.png' })
