/**
 * round-01.mjs — 物料码带批号/数量:信息条显示 + 扫到的批次不领标黄(2026-12-02)
 *
 * 用户口径:「手机扫码的物料码会带(现在二维码)批次号和数量,要显示他们的信息,
 *   最好可以连带出仓库信息。但是不影响实际逻辑。可以不领这项批次号的料,但是标黄。」
 *
 * 验三处:
 *   ① 生产领料明细页:扫带批号/数量的标识卡码 → 信息条出现(物料/批号/数量/仓库/该批可用),
 *      再取消勾选「扫到」那一批 → 该行标黄 + 黄条提示(仍可写入/提交,不影响逻辑)
 *   ② 其他领料:同样显示信息条;取消扫到批次 → 标黄
 *   ③ 生产退料:显示信息条(批号/数量/仓库/可退)
 *
 * 登录:测试库(YJ_TEST)。只读:不提交、不生成单据。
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

async function loginTest() {
  await page.evaluate(() => {
    try { localStorage.removeItem('mes_token'); localStorage.removeItem('mes_user'); localStorage.removeItem('mes_factory') } catch (e) {}
  })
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
    return { a, b }
  })
  if (!filled.a) { console.log('not at login, hash=', await page.evaluate(() => location.hash)); return }
  await page.evaluate(() => {
    const s = [...document.querySelectorAll('.el-select')].find((x) => x.closest('.el-form'))
    if (s) s.click()
  })
  await page.waitForTimeout(1500)
  const picked = await page.evaluate(() => {
    const hit = [...document.querySelectorAll('.el-select-dropdown__item')].find((i) => (i.textContent || '').includes('测试库'))
    if (hit) { hit.click(); return (hit.textContent || '').trim() }
    return ''
  })
  console.log('factory =', picked)
  await page.waitForTimeout(500)
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').includes('进入系统'))
    if (b) b.click()
  })
  await page.waitForTimeout(5000)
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

/** 读信息条 + 批次表(含是否标黄) */
function readState() {
  return page.evaluate(() => {
    const info = document.querySelector('.sci')
    const rows = [...document.querySelectorAll('.mp-batch-row, .mo-batch-row')].map((r) => ({
      text: (r.innerText || '').replace(/\s+/g, ' ').trim(),
      checked: !!r.querySelector('.el-checkbox.is-checked'),
      skip: r.classList.contains('is-skip'),
      scanned: r.classList.contains('is-scanned'),
    }))
    return {
      infoStrip: info ? {
        text: (info.innerText || '').replace(/\s+/g, ' ').trim(),
        warn: info.classList.contains('is-warn'),
        kvs: [...info.querySelectorAll('.sci-kv')].map((k) => (k.textContent || '').replace(/\s+/g, ' ').trim()),
      } : null,
      batchRows: rows,
      skipHint: (document.querySelector('.mp-warn-skip, .mo-batch-tip-skip')?.textContent || '').replace(/\s+/g, ' ').trim(),
    }
  })
}

await page.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
await page.waitForTimeout(400)
await loginTest()
console.log('after login =', await page.evaluate(() => location.hash))

// ══ ① 生产领料明细页 ══════════════════════════════════════════════
await page.goto('http://localhost:5173/?mobile=1#/panelx/list/MOBILE_PICK', { timeout: 40000 })
await page.waitForTimeout(4500)
await page.evaluate(() => { const d = document.querySelector('.mp-doc'); if (d) d.click() })
await page.waitForTimeout(4000)

// 先扫「纯物料码」摸清有哪些批次
const code = await page.evaluate(() => {
  for (const r of [...document.querySelectorAll('.mp-line')]) {
    const dt = [...r.querySelectorAll('dt')]
    const dd = [...r.querySelectorAll('dd')]
    const i = dt.findIndex((x) => (x.textContent || '').trim().includes('物料编码'))
    if (i >= 0 && dd[i]) {
      const c = (dd[i].textContent || '').trim()
      if (c && !c.includes('**TB')) return c
    }
  }
  return ''
})
console.log('[①] plain scan =', code, '=>', await scanInto('扫物料码', code))
await page.waitForTimeout(2500)
const plain = await readState()
console.log('[①] 纯物料码后 信息条 =', JSON.stringify(plain.infoStrip))
const lots = plain.batchRows.map((r) => (r.text.match(/(PC0000|[A-Z]{1,4}-\d{6,}|\d{8,})/) || [''])[0]).filter(Boolean)
console.log('[①] 批次表行:', JSON.stringify(plain.batchRows.map((r) => r.text)))

// 再扫「带批号+数量」的标识卡码
const lot = lots[0] || 'PC0000'
const fullCode = `0@${code}@${lot}@100`
console.log('[①] full scan =', fullCode, '=>', await scanInto('扫物料码', fullCode))
await page.waitForTimeout(2600)
const withBatch = await readState()
console.log('[①] 带批号码后 =', JSON.stringify(withBatch, null, 2))
await shot('round-06-pick-codeinfo')

// 取消勾选「扫到」那一批 → 应为标黄
const unchecked = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.mp-batch-row')]
  const hit = rows.find((r) => r.classList.contains('is-scanned'))
  if (!hit) return 'no-scanned-row'
  const cb = hit.querySelector('.el-checkbox')
  if (cb) cb.click()
  return 'clicked'
})
await page.waitForTimeout(1200)
const afterUncheck = await readState()
console.log('[①] 取消勾选扫到的批次:', unchecked)
console.log('[①] 取消后 =', JSON.stringify({ skipRows: afterUncheck.batchRows.filter((r) => r.skip), skipHint: afterUncheck.skipHint }, null, 2))
await shot('round-06-pick-skip-yellow')

// ══ ② 其他领料 ═══════════════════════════════════════════════════
await page.goto('http://localhost:5173/?mobile=1#/panelx/list/MOBILE_OTHER_PICK', { timeout: 40000 })
await page.waitForTimeout(4000)
console.log('[②] scan =', await scanInto('扫描或输入物料码', '0@HP-12@PC0000@50'))
await page.waitForTimeout(2600)
const other = await readState()
console.log('[②] 其他领料 信息条 =', JSON.stringify(other.infoStrip, null, 2))
await shot('round-06-other-codeinfo')

// ══ ③ 生产退料 ═══════════════════════════════════════════════════
await page.goto('http://localhost:5173/?mobile=1#/panelx/list/MOBILE_RETURN', { timeout: 40000 })
await page.waitForTimeout(4500)
await page.evaluate(() => { const d = document.querySelector('.mr-doc'); if (d) d.click() })
await page.waitForTimeout(4000)
const retCode = await page.evaluate(() => {
  for (const r of [...document.querySelectorAll('.mp-line')]) {
    const dt = [...r.querySelectorAll('dt')]
    const dd = [...r.querySelectorAll('dd')]
    const i = dt.findIndex((x) => (x.textContent || '').trim().includes('物料编码'))
    if (i >= 0 && dd[i]) {
      const c = (dd[i].textContent || '').trim()
      if (c && !c.includes('**TB')) return c
    }
  }
  return ''
})
console.log('[③] scan =', `0@${retCode}@20261014001@25`, '=>', await scanInto('扫物料码', `0@${retCode}@20261014001@25`))
await page.waitForTimeout(2600)
const ret = await readState()
console.log('[③] 生产退料 信息条 =', JSON.stringify(ret.infoStrip, null, 2))
await shot('round-06-return-codeinfo')

await task.finish({ keep: [] })
