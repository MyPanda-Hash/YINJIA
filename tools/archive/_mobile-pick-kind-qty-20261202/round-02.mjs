/**
 * round-02.mjs — 2026-12-02 三项改动:手机端 UI 逐条读数取证
 *
 * ① 生成工单领料/退料单:扫工单码 → 弹「生成哪种领料单」→ 选组装 → 队列行带「组装」标签
 * ② 生产领料明细:扫物料 → 数量框 = 需求数量,且小数按需显示(5.8 / 1000,不是 5.8000)
 * ③ 其他领料 / 其他退料:扫物料 → 数量框 = 0(不是 1.00 / 可用量)
 *
 * 只读:不点提交、不生成单据(生成页只在队列里放一行随即清空)。
 * 账号 admin / 工厂「YINJIA-MES·测试库」(YJ_TEST,库里有未完成领料单可扫)。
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

/** 登录并选「测试库」工厂 */
async function loginTest() {
  const atLogin = await page.evaluate(() => !!document.querySelector('input[placeholder*="密码"]'))
  if (!atLogin) return false
  await page.evaluate(() => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const ins = [...document.querySelectorAll('input')]
    setVal(ins.find((i) => (i.placeholder || '').includes('账号')), 'admin')
    setVal(ins.find((i) => (i.placeholder || '').includes('密码')), '123456')
  })
  await page.waitForTimeout(400)
  await page.click('.el-select')
  await page.waitForTimeout(700)
  const picked = await page.evaluate(() => {
    const items = [...document.querySelectorAll('.el-select-dropdown__item')]
    const hit = items.find((i) => (i.textContent || '').includes('测试库'))
    if (hit) { hit.click(); return (hit.textContent || '').trim() }
    return ''
  })
  console.log('factory =', picked)
  await page.waitForTimeout(500)
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(4500)
  return true
}

/** 按 placeholder 找输入框,填值并回车(模拟扫码枪) */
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

// 登录(测试库)+ 手机视口
await page.goto('http://localhost:5173/?mobile=1#/login', { timeout: 40000 })
await page.waitForTimeout(2500)
await loginTest()
await phone(true)
console.log('after login =', await page.evaluate(() => location.hash))

// ══ ① 生成工单领料/退料单:扫工单码 → 选类型 ══════════════════════════
await page.goto('http://localhost:5173/?mobile=1#/panelx/list/MOBILE_PICK_CREATE', { timeout: 40000 })
await page.waitForTimeout(4000)
console.log('scan wo =>', await scanInto('扫工单码', 'GD-2026-11-0018'))
await page.waitForTimeout(1500)
const dlg = await page.evaluate(() => ({
  dialogShown: !!document.querySelector('.pck-dlg') && document.querySelector('.pck-dlg').offsetParent !== null,
  title: (document.querySelector('.pck-dlg .el-dialog__title')?.textContent || '').trim(),
  options: [...document.querySelectorAll('.pck-dlg .pck-item')].map((i) => ({
    title: (i.querySelector('.pck-title')?.textContent || '').trim(),
    sub: (i.querySelector('.pck-sub')?.textContent || '').trim(),
  })),
  hint: (document.querySelector('.pck-dlg .pck-hint')?.textContent || '').trim(),
  queueBeforeChoose: document.querySelectorAll('.mp-queue-row').length,
}))
console.log('=== ① 扫工单码后 ===')
console.log(JSON.stringify(dlg, null, 2))
await shot('round-02-kind-dialog')

await page.evaluate(() => {
  const hit = [...document.querySelectorAll('.pck-dlg .pck-item')]
    .find((i) => (i.querySelector('.pck-title')?.textContent || '').includes('混料'))
  if (hit) hit.click()
})
await page.waitForTimeout(900)
const queue = await page.evaluate(() => [...document.querySelectorAll('.mp-queue-row')].map((r) => ({
  wo: (r.querySelector('.mp-queue-no')?.textContent || '').trim(),
  kind: (r.querySelector('.mp-queue-kind')?.textContent || '').trim(),
})))
console.log('=== ① 选「混料领料」后的队列 ===')
console.log(JSON.stringify(queue, null, 2))
await shot('round-02-kind-queue')
// 清空队列(不留待生成数据)
await page.evaluate(() => { const c = document.querySelector('.mp-queue-clear'); if (c) c.click() })
await page.waitForTimeout(400)

// ══ ② 生产领料明细:数量 = 需求数量 + 小数按需 ═════════════════════════
await page.goto('http://localhost:5173/?mobile=1#/panelx/list/MOBILE_PICK', { timeout: 40000 })
await page.waitForTimeout(4000)
const openFirst = await page.evaluate(() => {
  const docs = [...document.querySelectorAll('.mp-doc')]
  if (!docs.length) return { opened: false }
  docs[0].click()
  return { opened: true, card: (docs[0].innerText || '').replace(/\s+/g, ' ').slice(0, 70) }
})
console.log('=== ② 打开第一张未完成单 ===')
console.log(JSON.stringify(openFirst, null, 2))
await page.waitForTimeout(3500)

// 从明细里挑一个非半成品编码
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
console.log('scan material =', target)
console.log('scan result =>', await scanInto('扫物料码', target))
await page.waitForTimeout(2600)
const pickQty = await page.evaluate(() => {
  const box = document.querySelector('.mp-qty')
  const inp = box?.querySelector('input')
  return {
    inputValue: inp ? inp.value : null,
    materialMeta: [...document.querySelectorAll('.mp-mat-meta')].map((m) => (m.textContent || '').replace(/\s+/g, ' ').trim()),
    stockBox: (document.querySelector('.mp-mat-stock')?.textContent || '').replace(/\s+/g, ' ').trim(),
    unit: (document.querySelector('.mp-qty-unit')?.textContent || '').trim(),
    batchFirst: (document.querySelector('.mp-batch-row .mp-bh-qty')?.textContent || '').trim(),
  }
})
console.log('=== ② 生产领料:扫物料后的数量框 ===')
console.log(JSON.stringify(pickQty, null, 2))
await shot('round-02-pick-qty')

// ══ ③ 其他领料 / 其他退料:默认 0 ═══════════════════════════════════
await page.goto('http://localhost:5173/?mobile=1#/panelx/list/MOBILE_OTHER_PICK', { timeout: 40000 })
await page.waitForTimeout(4000)
console.log('other pick scan =>', await scanInto('扫描或输入物料码', 'HP-12'))
await page.waitForTimeout(2600)
const otherPick = await page.evaluate(() => {
  const box = document.querySelector('.mo-qty')
  const inp = box?.querySelector('input')
  return {
    inputValue: inp ? inp.value : null,
    hasQtyBox: !!box,
    candidate: (document.querySelector('.mo-mat-name, .mo-cand, .mo-name')?.textContent || '').replace(/\s+/g, ' ').trim(),
    addDisabled: (() => { const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').includes('加入清单')); return b ? b.disabled : null })(),
  }
})
console.log('=== ③ 其他领料:扫物料后的数量框 ===')
console.log(JSON.stringify(otherPick, null, 2))
await shot('round-02-other-pick-qty')

await page.goto('http://localhost:5173/?mobile=1#/panelx/list/MOBILE_OTHER_RET', { timeout: 40000 })
await page.waitForTimeout(4000)
console.log('other ret scan =>', await scanInto('扫描或输入物料码', 'HP-12'))
await page.waitForTimeout(2600)
const otherRet = await page.evaluate(() => {
  const box = document.querySelector('.mo-qty')
  const inp = box?.querySelector('input')
  return { inputValue: inp ? inp.value : null, hasQtyBox: !!box }
})
console.log('=== ③ 其他退料:扫物料后的数量框 ===')
console.log(JSON.stringify(otherRet, null, 2))
await shot('round-02-other-ret-qty')

await task.finish({ keep: [] })
