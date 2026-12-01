/**
 * round-25.mjs — 查清「送料暂收单纸面明细」哪条规则把格子内容省略了(2026-11-30)
 *
 * 用户口径:「上面截图的订单不要出现图一那样格子内信息被省略的情况」
 * 图一红框 = 送料暂收单纸面明细(单号 / 物料编码 / 采购单号 / 采购订单行号…),
 *   单号显示成 `SL-2026-11-...`,采购订单行号显示成 `7.0000`(左边被切)。
 *
 * 本轮只读:在**生产实例**(36.140.66.163:8090)上打开送料暂收单,把明细表的
 *   表头/列宽/单元格 CSS(white-space / overflow / text-overflow / width / max-width)
 *   以及「文字宽 vs 可见宽」逐列量出来,定位是哪一层在截断。
 */
const task = await taskSpace('rail-expand-po-20261202')
const page = task.page('p1')
const OUT = 'C:/Users/Lenovo/ego/rail-expand-po-20261202'
const BASE = 'http://36.140.66.163:8090'

async function shot(name) {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) {
      await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    }
    await page.waitForTimeout(400)
  } catch (e) { console.log('restore skip: ' + e.message) }
  await page.screenshot({ path: `${OUT}/${name}.png` })
}

async function loginIfNeeded() {
  const atLogin = await page.evaluate(() => !!document.querySelector('input[placeholder*="密码"]'))
  if (!atLogin) return false
  await page.evaluate(() => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const ins = [...document.querySelectorAll('input')]
    const acc = ins.find((i) => (i.placeholder || '').includes('账号'))
    const pwd = ins.find((i) => (i.placeholder || '').includes('密码'))
    if (acc) setVal(acc, 'admin')
    if (pwd) setVal(pwd, '123456')
  })
  await page.waitForTimeout(800)
  await page.evaluate(() => document.querySelector('.el-select')?.click())
  await page.waitForTimeout(900)
  await page.evaluate(() => {
    const list = [...document.querySelectorAll('.el-select-dropdown__item')]
    const formal = list.find((i) => /YINJIA-MES/.test(i.textContent || '') && !/测试/.test(i.textContent || ''))
    ;(formal || list[0])?.click()
  })
  await page.waitForTimeout(500)
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(7000)
  return true
}

await page.goto(BASE + '/?mobile=0#/panelx/list/QC_RECV', { timeout: 60000 })
await page.waitForTimeout(3500)
await loginIfNeeded()
await page.goto(BASE + '/?mobile=0#/panelx/list/QC_RECV', { timeout: 60000 })
await page.waitForTimeout(6000)

const info = await page.evaluate(() => {
  // 纸面里的明细表:找含「采购订单行号」表头的那张表
  const tables = [...document.querySelectorAll('table')]
  const target = tables.find((t) => (t.textContent || '').includes('采购订单行号'))
  if (!target) {
    return {
      found: false,
      tableCount: tables.length,
      sample: tables.slice(0, 4).map((t) => (t.textContent || '').replace(/\s+/g, ' ').slice(0, 120)),
    }
  }
  const ths = [...target.querySelectorAll('thead th')].map((th) => {
    const r = th.getBoundingClientRect()
    const cs = getComputedStyle(th)
    return {
      label: (th.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 14),
      w: Math.round(r.width),
      css: { w: cs.width, minW: cs.minWidth, maxW: cs.maxWidth, overflow: cs.overflow, whiteSpace: cs.whiteSpace, textOverflow: cs.textOverflow },
    }
  })
  const firstRow = target.querySelector('tbody tr')
  const tds = firstRow ? [...firstRow.querySelectorAll('td')].map((td) => {
    const inner = td.querySelector('*')
    const cs = getComputedStyle(inner || td)
    const csTd = getComputedStyle(td)
    return {
      text: (td.textContent || '').trim().slice(0, 20),
      visible: Math.round(td.getBoundingClientRect().width),
      contentW: Math.round(td.scrollWidth),
      clipped: td.scrollWidth > td.clientWidth + 1,
      innerTag: inner ? inner.tagName + '.' + (inner.className || '') : null,
      cssTd: { overflow: csTd.overflow, whiteSpace: csTd.whiteSpace, textOverflow: csTd.textOverflow, w: csTd.width, maxW: csTd.maxWidth, padding: csTd.padding },
      cssInner: inner ? { overflow: cs.overflow, whiteSpace: cs.whiteSpace, textOverflow: cs.textOverflow, w: cs.width, maxW: cs.maxWidth, display: cs.display } : null,
    }
  }) : []
  const tableCs = getComputedStyle(target)
  return {
    found: true,
    table: { w: Math.round(target.getBoundingClientRect().width), layout: tableCs.tableLayout, css: { w: tableCs.width, minW: tableCs.minWidth } },
    ths,
    tds,
    parentClass: target.closest('[class]')?.className || '',
  }
})

console.log('=== 纸面明细表诊断(生产实例)===')
console.log(JSON.stringify(info, null, 2))
await shot('round-25-recv-detail-clip')
await task.finish({ keep: [] })
