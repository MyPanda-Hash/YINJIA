/**
 * round-02.mjs — 物料码批号/数量信息条 + 「扫到的批次不领标黄」实测(2026-12-02)
 *
 * 数据前提(测试库实测):
 *   A-48-01 在 v_stock_pick 有**两行**:成品B仓 / 批号空 / 4664,以及 成品B仓 / 20261113009 / 1。
 *   ⇒ 扫 `0@A-48-01@20261113009@1` 能同时验到:
 *       · 信息条把码里的「批号 20261113009 / 数量 1」摆出来,并连带出该批的仓库(=成品B仓)与可用量(=1);
 *       · 填 5 时,扫到的那批先扣 1、其余从无批号那行补 4;
 *       · **取消勾选扫到的那一批** ⇒ 该行标黄 + 黄条提示(仍可加入清单/提交,不影响逻辑)。
 *
 * 另外两页(生产领料/生产退料)只验信息条本身:它们按单据明细里的物料走,
 * 测试库这些物料在库存里没有带批号的行 ⇒ 会走「码里这一批在库存里没找到」的黄条提示(也是预期行为)。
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
async function setQty(selector, value) {
  return page.evaluate(({ selector, value }) => {
    const el = document.querySelector(selector)
    if (!el) return 'no-input:' + selector
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, String(value))
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
    el.dispatchEvent(new Event('blur', { bubbles: true }))
    return el.value
  }, { selector, value })
}
function readState() {
  return page.evaluate(() => {
    const info = document.querySelector('.sci')
    return {
      infoStrip: info ? {
        warn: info.classList.contains('is-warn'),
        kvs: [...info.querySelectorAll('.sci-kv')].map((k) => (k.textContent || '').replace(/\s+/g, ' ').trim()),
        note: (info.querySelector('.sci-note, .sci-warn')?.textContent || '').replace(/\s+/g, ' ').trim(),
      } : null,
      rows: [...document.querySelectorAll('.mp-batch-row, .mo-batch-row')].map((r) => ({
        text: (r.innerText || '').replace(/\s+/g, ' ').trim(),
        checked: !!r.querySelector('.el-checkbox.is-checked'),
        scanned: r.classList.contains('is-scanned'),
        skip: r.classList.contains('is-skip'),
      })),
      skipHint: (document.querySelector('.mp-warn-skip, .mo-batch-tip-skip')?.textContent || '').replace(/\s+/g, ' ').trim(),
    }
  })
}

// ══ ① 其他领料:连带仓库 + 扫到批次不领标黄 ═══════════════════════════
await page.goto('http://localhost:5173/?mobile=1#/panelx/list/MOBILE_OTHER_PICK', { timeout: 40000 })
await page.waitForTimeout(4000)
console.log('[①] scan =', await scanInto('扫描或输入物料码', '0@A-48-01@20261113009@1'))
await page.waitForTimeout(2500)
console.log('[①] 扫码后 =', JSON.stringify(await readState(), null, 2))
await shot('round-07-other-codeinfo')

// 填 5:扫到的那批先扣 1,其余从无批号那行补
console.log('[①] set qty =', await setQty('.mo-qty input', 5))
await page.waitForTimeout(1200)
const filled = await readState()
console.log('[①] 填 5 后 rows =', JSON.stringify(filled.rows, null, 2))

// 取消勾选「扫到」那一批 ⇒ 标黄
const clicked = await page.evaluate(() => {
  const hit = [...document.querySelectorAll('.mo-batch-row')].find((r) => r.classList.contains('is-scanned'))
  if (!hit) return 'no-scanned-row'
  const cb = hit.querySelector('.el-checkbox')
  if (cb) { cb.click(); return 'clicked' }
  return 'no-checkbox'
})
await page.waitForTimeout(1200)
const afterUncheck = await readState()
console.log('[①] 取消扫到批次:', clicked)
console.log('[①] 取消后 =', JSON.stringify({ rows: afterUncheck.rows, skipHint: afterUncheck.skipHint }, null, 2))
await shot('round-07-other-skip-yellow')

// ══ ② 生产退料:信息条(批号/数量) ═══════════════════════════════════
await page.goto('http://localhost:5173/?mobile=1#/panelx/list/MOBILE_RETURN', { timeout: 40000 })
await page.waitForTimeout(5000)
const listInfo = await page.evaluate(() => ({ docs: document.querySelectorAll('.mr-doc').length, head: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 90) }))
console.log('[②] 生产退料列表 =', JSON.stringify(listInfo))
await page.evaluate(() => { const d = document.querySelector('.mr-doc'); if (d) d.click() })
await page.waitForTimeout(5000)
// 从明细读物料编码(生产退料明细行也用 .mp-line? 兜底读所有 dd)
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
console.log('[②] 明细物料 =', code)
if (code) {
  console.log('[②] scan =', await scanInto('扫物料码', `0@${code}@PC0000@25`))
  await page.waitForTimeout(2600)
  console.log('[②] 扫码后 =', JSON.stringify(await readState(), null, 2))
  await shot('round-07-return-codeinfo')
} else {
  console.log('[②] 没读到明细物料,跳过')
  await shot('round-07-return-page')
}

await task.finish({ keep: [] })
