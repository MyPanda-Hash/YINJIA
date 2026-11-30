/**
 * round-01.mjs — 2026-12-02 三项改动实测(手机扫码,测试账套)
 *
 * 用户口径:
 *   ① 「扫码生成生产领料单(组装和混料),不要同时生成,需要和生产领料扫工单码一样做选择」
 *   ② 「生产领料填数时,数量是需求数量;小数的显示是有带小数才显示小数,没有就不要」
 *   ③ 「其他领料、生产退料、其他退料扫物料码后都是默认直接是 0,不要带小数」
 *
 * 本脚本只做**只读**操作(扫码解锁/填数不提交),逐条读数取证:
 *   - 生成页:扫工单码 → 弹「生成哪种领料单」→ 选组装 → 队列行带类型标签
 *   - 生产领料明细:扫物料 → 数量框的值 = 需求数量,且无多余小数(5.8 / 1000)
 *   - 其他领料 / 生产退料 / 其他退料:扫物料后数量框 = 0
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

/** 手机视口(390×844) */
async function phone(on) {
  if (on) await page.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
  else await page.cdp('Emulation.clearDeviceMetricsOverride')
  await page.waitForTimeout(500)
}

/** 登录(需要选「测试库」工厂) */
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
  await page.waitForTimeout(500)
  // 工厂 = 测试库
  const picked = await page.evaluate(() => {
    const txt = document.body.innerText || ''
    return txt.includes('测试库')
  })
  if (!picked) {
    await page.click('.el-select')
    await page.waitForTimeout(600)
    const ok = await page.evaluate(() => {
      const items = [...document.querySelectorAll('.el-select-dropdown__item')]
      const hit = items.find((i) => (i.textContent || '').includes('测试库'))
      if (hit) { hit.click(); return true }
      return false
    })
    console.log('factory picked:', ok)
    await page.waitForTimeout(500)
  }
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(4500)
  return true
}

/** 在指定输入框里填值并回车(模拟扫码枪) */
async function typeEnter(selector, value) {
  return page.evaluate(({ selector, value }) => {
    const el = document.querySelector(selector)
    if (!el) return 'no-input'
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
    el.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }))
    return 'ok'
  }, { selector, value })
}

// ── 登录(测试账套)+ 手机视口 ────────────────────────────────────────
await page.goto('http://localhost:5173/?mobile=1#/login', { timeout: 40000 })
await page.waitForTimeout(2500)
await loginTest()
await phone(true)
console.log('after login =', await page.evaluate(() => location.hash))

// ══ ① 生成工单领料/退料单:扫工单码 → 选类型 ══════════════════════════
await page.goto('http://localhost:5173/?mobile=1#/panelx/list/MOBILE_PICK_CREATE', { timeout: 40000 })
await page.waitForTimeout(3500)
await typeEnter('.mp input', 'GD-2026-11-0018')
await page.waitForTimeout(1200)
const dlg = await page.evaluate(() => {
  const d = document.querySelector('.pck-dlg')
  const items = [...document.querySelectorAll('.pck-dlg .pck-item')]
  return {
    dialogShown: !!d && d.offsetParent !== null,
    title: (document.querySelector('.pck-dlg .el-dialog__title')?.textContent || '').trim(),
    options: items.map((i) => (i.querySelector('.pck-title')?.textContent || '').trim()),
    hint: (document.querySelector('.pck-dlg .pck-hint')?.textContent || '').trim(),
    queueCount: document.querySelectorAll('.mp-queue-row').length,
  }
})
console.log('=== ① 扫工单码后的选择框 ===')
console.log(JSON.stringify(dlg, null, 2))
await shot('round-01-kind-dialog')

// 选「组装领料」
await page.evaluate(() => {
  const items = [...document.querySelectorAll('.pck-dlg .pck-item')]
  const asm = items.find((i) => (i.querySelector('.pck-title')?.textContent || '').includes('组装'))
  if (asm) asm.click()
})
await page.waitForTimeout(900)
const queue = await page.evaluate(() => ({
  rows: [...document.querySelectorAll('.mp-queue-row')].map((r) => ({
    wo: (r.querySelector('.mp-queue-no')?.textContent || '').trim(),
    kind: (r.querySelector('.mp-queue-kind')?.textContent || '').trim(),
  })),
}))
console.log('=== ① 队列(选组装后)===')
console.log(JSON.stringify(queue, null, 2))
await shot('round-01-kind-queue')

// 清空队列,别把状态带到后面
await page.evaluate(() => {
  const c = [...document.querySelectorAll('.mp-queue-clear')][0]
  if (c) c.click()
})
await page.waitForTimeout(400)

// ══ ② 生产领料明细:数量 = 需求数量,小数按需 ═══════════════════════════
await page.goto('http://localhost:5173/?mobile=1#/panelx/list/MOBILE_PICK', { timeout: 40000 })
await page.waitForTimeout(3500)
const opened = await page.evaluate(() => {
  const docs = [...document.querySelectorAll('.mp-doc')]
  if (!docs.length) return { opened: false, reason: 'no-doc', groups: [...document.querySelectorAll('.mp-grp-title')].map((g) => (g.textContent || '').trim()) }
  docs[0].click()
  return { opened: true, text: (docs[0].innerText || '').replace(/\s+/g, ' ').slice(0, 80) }
})
console.log('=== ② 打开第一张未完成领料单 ===')
console.log(JSON.stringify(opened, null, 2))
await page.waitForTimeout(3500)

const codes = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.mp-line')]
  return rows.map((r) => (r.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 60))
})
console.log('=== ② 明细行(前 3)===')
console.log(JSON.stringify(codes.slice(0, 3), null, 2))

// 从明细里取一个非半成品编码去扫
const target = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.mp-line')]
  for (const r of rows) {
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
console.log('will scan material =', target)
await typeEnter('.mp input', target)
await page.waitForTimeout(2500)
const pickQty = await page.evaluate(() => {
  const box = document.querySelector('.mp-qty')
  const inp = box?.querySelector('input')
  const meta = [...document.querySelectorAll('.mp-mat-meta')].map((m) => (m.textContent || '').replace(/\s+/g, ' ').trim())
  const stock = (document.querySelector('.mp-mat-stock')?.textContent || '').replace(/\s+/g, ' ').trim()
  return { value: inp ? inp.value : null, meta, stock, unit: (document.querySelector('.mp-qty-unit')?.textContent || '').trim() }
})
console.log('=== ② 生产领料:扫码后数量框 ===')
console.log(JSON.stringify(pickQty, null, 2))
await shot('round-01-pick-qty')

// ══ ③ 其他领料 / 其他退料 / 生产退料:默认 0 ═════════════════════════
await page.goto('http://localhost:5173/?mobile=1#/panelx/list/MOBILE_OTHER_PICK', { timeout: 40000 })
await page.waitForTimeout(3500)
await typeEnter('.mo input, .mp input', 'HP-12')
await page.waitForTimeout(2500)
const otherPick = await page.evaluate(() => {
  const box = document.querySelector('.mo-qty')
  const inp = box?.querySelector('input')
  const hint = (document.querySelector('.mo-qty-hint')?.textContent || '').trim()
  return { value: inp ? inp.value : null, hint, hasBox: !!box }
})
console.log('=== ③ 其他领料:扫码后数量框 ===')
console.log(JSON.stringify(otherPick, null, 2))
await shot('round-01-other-pick-qty')

await page.goto('http://localhost:5173/?mobile=1#/panelx/list/MOBILE_OTHER_RET', { timeout: 40000 })
await page.waitForTimeout(3500)
await typeEnter('.mo input, .mp input', 'HP-12')
await page.waitForTimeout(2500)
const otherRet = await page.evaluate(() => {
  const box = document.querySelector('.mo-qty')
  const inp = box?.querySelector('input')
  return { value: inp ? inp.value : null, hasBox: !!box }
})
console.log('=== ③ 其他退料:扫码后数量框 ===')
console.log(JSON.stringify(otherRet, null, 2))
await shot('round-01-other-ret-qty')

await task.finish({ keep: [] })
