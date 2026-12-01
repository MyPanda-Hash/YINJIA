/**
 * round-05.mjs — ②生产领料数量=需求数量(小数按需)+ 生产退料默认 0(2026-12-02)
 *
 * 登录「测试库」工厂的做法(round-02 踩到的坑):登录页的「登录工厂」是 el-select,
 * 默认选中的是**正式库**;必须先点开、等选项渲染出来,再点「…测试库」那一条。
 * 这里把它写成 ensureTestFactory():先清登录态(删 mes_token),再稳当地选测试库。
 */
const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
const OUT = 'C:/Users/Lenovo/ego/pick-main-material-20261104'

async function shot(name) {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await page.waitForTimeout(350)
  } catch (e) { console.log('restore skip: ' + e.message) }
  await page.screenshot({ path: `${OUT}/${name}.png` })
}
async function phone(on) {
  if (on) await page.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
  else await page.cdp('Emulation.clearDeviceMetricsOverride')
  await page.waitForTimeout(500)
}
async function loginTestFactory() {
  // 清登录态(三个键都要清:token + 账号快照 + 工厂;只清 token 时 isLogin 仍可能为真)
  await page.evaluate(() => {
    try { localStorage.removeItem('mes_token'); localStorage.removeItem('mes_user'); localStorage.removeItem('mes_factory') } catch (e) {}
  })
  // 只改 hash 不会真刷新(SPA 接管)⇒ 带一个唯一 query 强制整页重载,才能读到"已清空的登录态"
  await page.goto(`http://localhost:5173/?mobile=1&r=${Date.now()}#/login`, { timeout: 40000 })
  await page.waitForTimeout(4000)

  const filled = await page.evaluate(() => {
    const setVal = (el, v) => {
      if (!el) return false
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
      return true
    }
    const ins = [...document.querySelectorAll('input')]
    const a = setVal(ins.find((i) => (i.placeholder || '').includes('账号')), 'admin')
    const b = setVal(ins.find((i) => (i.placeholder || '').includes('密码')), '123456')
    return { account: a, password: b, inputs: ins.length }
  })
  console.log('login form =', JSON.stringify(filled))
  if (!filled.account || !filled.password) {
    console.log('NOT at login page, hash =', await page.evaluate(() => location.hash))
    return ''
  }
  await page.waitForTimeout(400)

  // 打开「登录工厂」下拉(排除右上角语言下拉:工厂那个在 el-form 里)
  await page.evaluate(() => {
    const s = [...document.querySelectorAll('.el-select')].find((x) => x.closest('.el-form')) || document.querySelector('.el-select')
    if (s) s.click()
  })
  await page.waitForTimeout(1500)
  const options = await page.evaluate(() => [...document.querySelectorAll('.el-select-dropdown__item')].map((o) => (o.textContent || '').replace(/\s+/g, ' ').trim()))
  console.log('factory options =', JSON.stringify(options))
  const picked = await page.evaluate(() => {
    const items = [...document.querySelectorAll('.el-select-dropdown__item')]
    const hit = items.find((i) => (i.textContent || '').includes('测试库'))
    if (hit) { hit.click(); return (hit.textContent || '').trim() }
    return ''
  })
  console.log('factory picked =', picked)
  await page.waitForTimeout(600)
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(5000)
  return picked
}

async function scanInto(placeholderPart, value) {
  return page.evaluate(({ placeholderPart, value }) => {
    const el = [...document.querySelectorAll('input')].find((i) => (i.placeholder || '').includes(placeholderPart))
    if (!el) return 'no-input:' + placeholderPart
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
    el.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }))
    return 'ok'
  }, { placeholderPart, value })
}

await phone(true)
await loginTestFactory()
console.log('after login hash =', await page.evaluate(() => location.hash))

// ══ ② 生产领料明细:扫物料 → 数量框应 = 需求数量 ═══════════════════════
await page.goto('http://localhost:5173/?mobile=1#/panelx/list/MOBILE_PICK', { timeout: 40000 })
await page.waitForTimeout(5000)
const list = await page.evaluate(() => ({
  grpNums: [...document.querySelectorAll('.mp-grp-num')].map((g) => (g.textContent || '').trim()),
  docCount: document.querySelectorAll('.mp-doc').length,
}))
console.log('=== 生产领料列表 ===', JSON.stringify(list))

const openFirst = await page.evaluate(() => {
  const docs = [...document.querySelectorAll('.mp-doc')]
  if (!docs.length) return { opened: false }
  const card = (docs[0].innerText || '').replace(/\s+/g, ' ')
  docs[0].click()
  return { opened: true, card: card.slice(0, 90) }
})
console.log('=== 打开第一张未完成单 ===', JSON.stringify(openFirst))
await page.waitForTimeout(4000)

const lines = await page.evaluate(() => [...document.querySelectorAll('.mp-line')].slice(0, 4).map((r) => (r.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 70)))
console.log('=== 明细前 4 行 ===', JSON.stringify(lines, null, 2))

const target = await page.evaluate(() => {
  for (const r of [...document.querySelectorAll('.mp-line')]) {
    const dt = [...r.querySelectorAll('dt')]
    const dd = [...r.querySelectorAll('dd')]
    const i = dt.findIndex((x) => (x.textContent || '').trim().includes('物料编码'))
    if (i >= 0 && dd[i]) {
      const code = (dd[i].textContent || '').trim()
      if (code && !code.includes('**TB')) return code
    }
  }
  return ''
})
console.log('scan material =', target, '=>', await scanInto('扫物料码', target))
await page.waitForTimeout(2800)
const pickQty = await page.evaluate(() => {
  const box = document.querySelector('.mp-qty')
  const inp = box?.querySelector('input')
  return {
    inputValue: inp ? inp.value : null,
    meta: [...document.querySelectorAll('.mp-mat-meta')].map((m) => (m.textContent || '').replace(/\s+/g, ' ').trim()),
    stock: (document.querySelector('.mp-mat-stock')?.textContent || '').replace(/\s+/g, ' ').trim(),
    unit: (document.querySelector('.mp-qty-unit')?.textContent || '').trim(),
    batchFirstQty: (document.querySelector('.mp-batch-row .mp-bh-qty')?.textContent || '').trim(),
  }
})
console.log('=== ② 生产领料:扫物料后的数量框 ===')
console.log(JSON.stringify(pickQty, null, 2))
await shot('round-05-pick-qty')

// ══ ③b 生产退料:扫物料 → 退料数量应 = 0 ═════════════════════════════
await page.goto('http://localhost:5173/?mobile=1#/panelx/list/MOBILE_RETURN', { timeout: 40000 })
await page.waitForTimeout(5000)
const retList = await page.evaluate(() => ({
  docCount: document.querySelectorAll('.mr-doc').length,
  grpNums: [...document.querySelectorAll('.mr-grp-num')].map((g) => (g.textContent || '').trim()),
  bodyHead: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 160),
}))
console.log('=== 生产退料列表 ===', JSON.stringify(retList))

const openRet = await page.evaluate(() => {
  const docs = [...document.querySelectorAll('.mr-doc')]
  if (!docs.length) return { opened: false }
  const t = (docs[0].innerText || '').replace(/\s+/g, ' ')
  docs[0].click()
  return { opened: true, card: t.slice(0, 90) }
})
console.log('=== 打开第一张可退单 ===', JSON.stringify(openRet))
await page.waitForTimeout(4000)

const retTarget = await page.evaluate(() => {
  for (const r of [...document.querySelectorAll('.mp-line')]) {
    const dt = [...r.querySelectorAll('dt')]
    const dd = [...r.querySelectorAll('dd')]
    const i = dt.findIndex((x) => (x.textContent || '').trim().includes('物料编码'))
    if (i >= 0 && dd[i]) {
      const code = (dd[i].textContent || '').trim()
      if (code && !code.includes('**TB')) return code
    }
  }
  return ''
})
console.log('return scan material =', retTarget, '=>', await scanInto('扫物料码', retTarget))
await page.waitForTimeout(2800)
const retQty = await page.evaluate(() => {
  const box = document.querySelector('.mp-qty')
  const inp = box?.querySelector('input')
  return {
    inputValue: inp ? inp.value : null,
    meta: [...document.querySelectorAll('.mp-mat-meta')].map((m) => (m.textContent || '').replace(/\s+/g, ' ').trim()),
    canReturn: (document.querySelector('.mp-mat-stock')?.textContent || '').replace(/\s+/g, ' ').trim(),
    hint: (document.querySelector('.mp-hint')?.textContent || '').replace(/\s+/g, ' ').trim(),
  }
})
console.log('=== ③b 生产退料:扫物料后的数量框 ===')
console.log(JSON.stringify(retQty, null, 2))
await shot('round-05-return-qty')

await task.finish({ keep: [] })
