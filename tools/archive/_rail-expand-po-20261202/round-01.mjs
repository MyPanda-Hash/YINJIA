/**
 * round-01.mjs — 左栏「单据选择」两项体验修(2026-12-02 用户口径)
 *
 * 用户原话:
 *   ① 「只显示一个采购订单号,并且用...表示有多个订单号。」
 *   ② 「送料暂收、来料检验单不能够一个展开全部看全。不够方便」
 *
 * 本轮验证(取数读值,不读文本节点):
 *   ① 送料暂收单左栏「采购订单号」列:多单那张(SL-2026-11-0002 = "YJ-20261110-03、YJ-20261109-03")
 *      必须渲染成 "YJ-20261110-03...",且该列**不再**出现「、」;
 *   ② 栏头必须出现 ⤢ 展开按钮(title=展开);
 *   ③ 点展开:左栏整条被 teleport 到 body 且铺满视口(尺寸/行数取证),本页行一眼看全;
 *   ④ 点一行:大窗自动收起、右侧切到该单;
 *   ⑤ ESC 关大窗;
 *   ⑥ 来料检验单同样有 ⤢,展开后本页行全在;
 *   ⑦ 反证:未登记面板(采购订单 PU_ORDER)栏头**没有** ⤢(其他页面左栏零变化)。
 */
const task = await taskSpace('rail-expand-po-20261202')
const page = task.page('p1')
const OUT = 'C:/Users/Lenovo/ego/rail-expand-po-20261202'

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
  await page.waitForTimeout(600)
  const needFactory = await page.evaluate(() => (document.body.innerText || '').includes('请选择登录工厂'))
  if (needFactory) {
    await page.click('.el-select')
    await page.waitForTimeout(600)
    await page.click('.el-select-dropdown__item')
    await page.waitForTimeout(400)
  }
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(4500)
  return true
}

/** 左栏表格取值:表头文字 + 每行各格文字(只取 doc-select-rail 内的 table) */
async function railTable() {
  return await page.evaluate(() => {
    const rail = document.querySelector('.doc-select-rail')
    if (!rail) return { found: false }
    const table = rail.querySelector('.dsr-grid table')
    if (!table) return { found: true, hasTable: false }
    const heads = [...table.querySelectorAll('thead th')].map((th) => (th.textContent || '').trim())
    const rows = [...table.querySelectorAll('tbody tr')].slice(0, 60).map((tr) =>
      [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').trim()))
    return {
      found: true, hasTable: true, heads, rows,
      railTitle: (rail.querySelector('.dsr-title')?.textContent || '').trim(),
      expandBtn: !!rail.querySelector('.dsr-head-ops .dsr-coll[title="展开"]'),
      headOps: [...rail.querySelectorAll('.dsr-head-ops .dsr-coll')].map((s) => s.getAttribute('title')),
      count: (rail.querySelector('.dsr-count')?.textContent || '').trim(),
    }
  })
}

// ── 打开 5173 并登录 ─────────────────────────────────────────────────────
await page.goto('http://localhost:5173/#/panelx/list/QC_RECV', { timeout: 40000 })
await page.waitForTimeout(2500)
await loginIfNeeded()
await page.goto('http://localhost:5173/#/panelx/list/QC_RECV', { timeout: 40000 })
await page.waitForTimeout(3500)
await page.waitForSelector('.doc-select-rail .dsr-grid table', { timeout: 20000 })

const recv = await railTable()
console.log('=== ① 送料暂收单左栏(QC_RECV)===')
console.log(JSON.stringify({ heads: recv.heads, title: recv.railTitle, count: recv.count, headOps: recv.headOps }, null, 2))
const poIdx = recv.heads.indexOf('采购订单号')
console.log('采购订单号 列下标 =', poIdx)
const poCells = recv.rows.map((r) => r[0] + ' → ' + r[poIdx])
console.log('前 12 行采购订单号:\n' + poCells.slice(0, 12).join('\n'))
console.log('含「、」的格子 =', recv.rows.filter((r) => (r[poIdx] || '').includes('、')).length)
console.log('以 ... 结尾的格子 =', recv.rows.filter((r) => (r[poIdx] || '').endsWith('...')).length)
await shot('round-01-recv-rail')

// ── ②③ 点展开 ───────────────────────────────────────────────────────────
await page.evaluate(() => {
  const btn = document.querySelector('.doc-select-rail .dsr-head-ops .dsr-coll[title="展开"]')
  if (btn) btn.click()
})
await page.waitForTimeout(900)
const expanded = await page.evaluate(() => {
  const rails = [...document.querySelectorAll('.doc-select-rail.expanded')]
  const rail = rails[0]
  const inBody = rail ? rail.parentElement === document.body : false
  const r = rail ? rail.getBoundingClientRect() : null
  const grid = rail?.querySelector('.dsr-grid')
  const rows = rail ? [...rail.querySelectorAll('.dsr-grid tbody tr')] : []
  const lastRow = rows[rows.length - 1]?.getBoundingClientRect()
  return {
    expandedCount: rails.length,
    teleportedToBody: inBody,
    box: r ? { w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top) } : null,
    viewport: { w: window.innerWidth, h: window.innerHeight },
    backdrop: !!document.querySelector('.dsr-backdrop'),
    rowCount: rows.length,
    lastRowBottom: lastRow ? Math.round(lastRow.bottom) : null,
    gridScrolls: grid ? grid.scrollHeight > grid.clientHeight + 2 : null,
    bodyOverflow: document.body.style.overflow,
    headOps: rail ? [...rail.querySelectorAll('.dsr-head-ops .dsr-coll')].map((s) => s.getAttribute('title')) : [],
  }
})
console.log('=== ②③ 展开态 ===')
console.log(JSON.stringify(expanded, null, 2))
await shot('round-01-recv-expanded')

// ── ④ 点行:大窗收起 + 右侧切单 ──────────────────────────────────────────
const beforeNo = await page.evaluate(() => (document.querySelector('.dsr-grid tbody tr.active td')?.textContent || '').trim())
await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.doc-select-rail.expanded .dsr-grid tbody tr')]
  if (rows[1]) rows[1].click()
})
await page.waitForTimeout(1600)
const afterPick = await page.evaluate(() => ({
  stillExpanded: !!document.querySelector('.doc-select-rail.expanded'),
  backdrop: !!document.querySelector('.dsr-backdrop'),
  bodyOverflow: document.body.style.overflow,
  activeNo: (document.querySelector('.dsr-grid tbody tr.active td')?.textContent || '').trim(),
  // 纸面/表单上的单据编号(限定容器,别读到左栏)
  docNo: (document.querySelector('.doc-rail-main input, .rsp-no, .approval-layout .as-no')?.value
    || document.querySelector('.approval-layout')?.innerText?.slice(0, 0) || ''),
}))
console.log('=== ④ 点行之后(切单=' + beforeNo + ' → ' + afterPick.activeNo + ')===')
console.log(JSON.stringify(afterPick, null, 2))
await shot('round-01-recv-after-pick')

// ── ⑤ ESC 关大窗 ────────────────────────────────────────────────────────
await page.evaluate(() => {
  const btn = document.querySelector('.doc-select-rail .dsr-head-ops .dsr-coll[title="展开"]')
  if (btn) btn.click()
})
await page.waitForTimeout(700)
await page.keyboard.press('Escape')
await page.waitForTimeout(600)
const afterEsc = await page.evaluate(() => ({
  stillExpanded: !!document.querySelector('.doc-select-rail.expanded'),
  bodyOverflow: document.body.style.overflow,
}))
console.log('=== ⑤ ESC ===')
console.log(JSON.stringify(afterEsc, null, 2))

// ── ⑥ 来料检验单 ────────────────────────────────────────────────────────
await page.goto('http://localhost:5173/#/panelx/list/QC_INSP', { timeout: 40000 })
await page.waitForTimeout(3500)
await page.waitForSelector('.doc-select-rail .dsr-grid table', { timeout: 20000 })
const insp = await railTable()
console.log('=== ⑥ 来料检验单左栏(QC_INSP)===')
console.log(JSON.stringify({ heads: insp.heads, title: insp.railTitle, count: insp.count, headOps: insp.headOps }, null, 2))
const ipoIdx = insp.heads.indexOf('采购订单号')
console.log('采购订单号列下标 =', ipoIdx, '样例:', insp.rows.slice(0, 5).map((r) => r[0] + ' → ' + r[ipoIdx]))
await shot('round-01-insp-rail')

await page.evaluate(() => {
  const btn = document.querySelector('.doc-select-rail .dsr-head-ops .dsr-coll[title="展开"]')
  if (btn) btn.click()
})
await page.waitForTimeout(900)
const inspExpanded = await page.evaluate(() => {
  const rail = document.querySelector('.doc-select-rail.expanded')
  const r = rail?.getBoundingClientRect()
  const rows = rail ? [...rail.querySelectorAll('.dsr-grid tbody tr')] : []
  return {
    expanded: !!rail,
    box: r ? { w: Math.round(r.width), h: Math.round(r.height) } : null,
    viewport: { w: window.innerWidth, h: window.innerHeight },
    rowCount: rows.length,
    gridScrolls: rail?.querySelector('.dsr-grid') ? rail.querySelector('.dsr-grid').scrollHeight > rail.querySelector('.dsr-grid').clientHeight + 2 : null,
  }
})
console.log('=== ⑥ 来料检验单展开态 ===')
console.log(JSON.stringify(inspExpanded, null, 2))
await shot('round-01-insp-expanded')
await page.keyboard.press('Escape')
await page.waitForTimeout(500)

// ── ⑦ 反证:采购订单左栏没有展开按钮 ────────────────────────────────────
await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 40000 })
await page.waitForTimeout(3500)
const pu = await page.evaluate(() => {
  const rail = document.querySelector('.doc-select-rail')
  return {
    hasRail: !!rail,
    headOps: rail ? [...rail.querySelectorAll('.dsr-head-ops .dsr-coll')].map((s) => s.getAttribute('title')) : [],
    expandBtn: !!rail?.querySelector('.dsr-coll[title="展开"]'),
  }
})
console.log('=== ⑦ 反证:采购订单(PU_ORDER)左栏 ===')
console.log(JSON.stringify(pu, null, 2))
await shot('round-01-pu-order-rail')

await task.finish({ keep: [] })
