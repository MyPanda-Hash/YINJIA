/**
 * round-06.mjs — 正式验证(2026-12-02 两项体验修)
 *
 * 前置:round-05 证明列表能取到 259 条(之前的 0 条是 vite 刚重启的瞬态),会话仍在。
 * 本轮取数读值(读单元格文字/控件 value,不读 innerText 猜):
 *   ① 送料暂收单左栏「采购订单号」:多单那张只印第一个号 + `...`,整列不再出现「、」;
 *   ② 点 ⤢ 展开:整条左栏 teleport 到 body 铺满视口,本页 50 行一眼看全(不内滚);
 *   ③ 展开态点一行:大窗收起、右侧换成该单;
 *   ④ ESC 也能关;
 *   ⑤ 来料检验单同样(采购订单号 + 展开);
 *   ⑥ 反证:采购订单左栏没有 ⤢。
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

async function gotoSafe(hash) {
  await page.goto('http://localhost:5173/?mobile=0' + hash, { timeout: 40000 })
  await page.waitForTimeout(3000)
  const atLogin = await page.evaluate(() => !!document.querySelector('input[placeholder*="密码"]'))
  if (atLogin) {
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
    await page.waitForTimeout(700)
    const needFactory = await page.evaluate(() => (document.body.innerText || '').includes('请选择登录工厂'))
    if (needFactory) {
      await page.click('.el-select')
      await page.waitForTimeout(700)
      await page.click('.el-select-dropdown__item')
      await page.waitForTimeout(400)
    }
    await page.evaluate(() => {
      const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
      if (btn) btn.click()
    })
    await page.waitForTimeout(5500)
    await page.goto('http://localhost:5173/?mobile=0' + hash, { timeout: 40000 })
  }
  await page.waitForTimeout(3000)
  // 等到左栏真有行(最多 20 秒)
  await page.waitForFunction(
    () => {
      const r = document.querySelector('.doc-select-rail')
      const rows = r ? r.querySelectorAll('.dsr-grid tbody tr') : []
      return rows.length > 0 && !(rows.length === 1 && (rows[0].textContent || '').includes('暂无数据'))
    },
    undefined,
    { timeout: 20000 },
  ).catch((e) => console.log('wait rows timeout: ' + e.message))
}

async function railInfo() {
  return await page.evaluate(() => {
    const rail = document.querySelector('.doc-select-rail')
    if (!rail) return { found: false }
    const table = rail.querySelector('.dsr-grid table')
    const heads = [...table.querySelectorAll('thead th')].map((th) => (th.textContent || '').trim())
    const rows = [...table.querySelectorAll('tbody tr')].map((tr) =>
      [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').trim()))
    return {
      found: true,
      railTitle: (rail.querySelector('.dsr-title')?.textContent || '').trim(),
      count: (rail.querySelector('.dsr-count')?.textContent || '').trim(),
      headOps: [...rail.querySelectorAll('.dsr-head-ops .dsr-coll')].map((s) => s.getAttribute('title')),
      heads, rows,
    }
  })
}

// ═════ 送料暂收单 ═════
await gotoSafe('#/panelx/list/QC_RECV')
const recv = await railInfo()
const poIdx = recv.heads.indexOf('采购订单号')
console.log('=== ① 送料暂收单左栏 ===')
console.log(JSON.stringify({ title: recv.railTitle, count: recv.count, headOps: recv.headOps, heads: recv.heads, rows: recv.rows.length }, null, 2))
console.log('采购订单号列下标 =', poIdx)
const dots = recv.rows.filter((r) => (r[poIdx] || '').endsWith('...'))
console.log('以 ... 结尾的行 =', dots.length, dots.map((r) => r[0] + ' → ' + r[poIdx]).join(' | '))
console.log('仍含「、」的行 =', recv.rows.filter((r) => (r[poIdx] || '').includes('、')).length)
console.log('前 10 行(单号 → 采购订单号):')
console.log(recv.rows.slice(0, 10).map((r) => r[0] + ' → ' + r[poIdx]).join('\n'))
await shot('round-06-recv-rail')

// 翻到有「多单」的那一页找证据(测试库 SL-2026-11-0003/0004/0005/0010 都是多单)
let multiFound = null
if (!dots.length) {
  for (let p = 2; p <= 6; p++) {
    await page.evaluate(() => {
      const btn = [...document.querySelectorAll('.drp .drp-btn')].find((b) => b.getAttribute('title') === '下一页')
      if (btn) btn.click()
    })
    await page.waitForTimeout(2200)
    const info = await railInfo()
    const hit = info.rows.filter((r) => (r[poIdx] || '').endsWith('...'))
    console.log(`第 ${p} 页: 行数 ${info.rows.length}, 带 ... 的采购订单号 ${hit.length} 条`)
    if (hit.length) { multiFound = hit; break }
  }
  console.log('多单页证据 =', JSON.stringify(multiFound))
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.drp .drp-btn')].find((b) => b.getAttribute('title') === '首页')
    if (btn) btn.click()
  })
  await page.waitForTimeout(2200)
}

// ═════ 展开 ═════
await page.evaluate(() => {
  const btn = document.querySelector('.doc-select-rail .dsr-head-ops .dsr-coll[title="展开"]')
  if (btn) btn.click()
})
await page.waitForTimeout(1000)
const exp = await page.evaluate(() => {
  const rail = document.querySelector('.doc-select-rail.expanded')
  const r = rail?.getBoundingClientRect()
  const grid = rail?.querySelector('.dsr-grid')
  const rows = rail ? [...rail.querySelectorAll('.dsr-grid tbody tr')] : []
  const last = rows[rows.length - 1]?.getBoundingClientRect()
  return {
    expanded: !!rail,
    parentIsBody: rail ? rail.parentElement === document.body : false,
    box: r ? { w: Math.round(r.width), h: Math.round(r.height) } : null,
    viewport: { w: window.innerWidth, h: window.innerHeight },
    backdrop: !!document.querySelector('.dsr-backdrop'),
    rows: rows.length,
    lastRowVisible: last ? last.bottom <= window.innerHeight : null,
    gridScrolls: grid ? grid.scrollHeight > grid.clientHeight + 2 : null,
    bodyOverflow: document.body.style.overflow,
    headOps: rail ? [...rail.querySelectorAll('.dsr-head-ops .dsr-coll')].map((s) => s.getAttribute('title')) : [],
    rowHeight: rows[0] ? Math.round(rows[0].getBoundingClientRect().height) : 0,
  }
})
console.log('=== ② 展开态(送料暂收单)===')
console.log(JSON.stringify(exp, null, 2))
await shot('round-06-recv-expanded')

// ═════ 展开态点第 2 行 ═════
const pickTarget = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.doc-select-rail.expanded .dsr-grid tbody tr')]
  return rows[1] ? (rows[1].querySelector('td')?.textContent || '').trim() : ''
})
await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.doc-select-rail.expanded .dsr-grid tbody tr')]
  if (rows[1]) rows[1].click()
})
await page.waitForTimeout(2500)
const afterPick = await page.evaluate(() => {
  const rail = document.querySelector('.doc-select-rail')
  const active = rail?.querySelector('.dsr-grid tbody tr.active td')?.textContent?.trim() || ''
  // 右侧单据区的「单号」控件值(限定容器,不读左栏)
  const main = document.querySelector('.doc-rail-main') || document.querySelector('.approval-layout')
  let sheetNo = ''
  if (main) {
    const inp = [...main.querySelectorAll('input')].find((i) => /^SL-/.test(i.value || ''))
    if (inp) sheetNo = inp.value
    if (!sheetNo) {
      const m = (main.innerText || '').match(/SL-\d{4}-\d{2}-\d{4}/)
      if (m) sheetNo = m[0]
    }
  }
  return {
    stillExpanded: !!document.querySelector('.doc-select-rail.expanded'),
    backdrop: !!document.querySelector('.dsr-backdrop'),
    bodyOverflow: document.body.style.overflow,
    activeNo: active,
    sheetNo,
    railCollapsed: !rail,
  }
})
console.log('=== ③ 展开态点行(目标 ' + pickTarget + ')===')
console.log(JSON.stringify(afterPick, null, 2))
await shot('round-06-recv-after-pick')

// ═════ ESC ═════
await page.evaluate(() => {
  const btn = document.querySelector('.doc-select-rail .dsr-head-ops .dsr-coll[title="展开"]')
  if (btn) btn.click()
})
await page.waitForTimeout(800)
const beforeEsc = await page.evaluate(() => !!document.querySelector('.doc-select-rail.expanded'))
await page.keyboard.press('Escape')
await page.waitForTimeout(700)
const afterEsc = await page.evaluate(() => ({
  stillExpanded: !!document.querySelector('.doc-select-rail.expanded'),
  bodyOverflow: document.body.style.overflow,
  railStillThere: !!document.querySelector('.doc-select-rail'),
}))
console.log('=== ④ ESC(展开=' + beforeEsc + ')===')
console.log(JSON.stringify(afterEsc, null, 2))

// ═════ 来料检验单 ═════
await gotoSafe('#/panelx/list/QC_INSP')
const insp = await railInfo()
const ipoIdx = insp.heads.indexOf('采购订单号')
console.log('=== ⑤ 来料检验单左栏 ===')
console.log(JSON.stringify({ title: insp.railTitle, count: insp.count, headOps: insp.headOps, heads: insp.heads, rows: insp.rows.length }, null, 2))
console.log('采购订单号样例:', insp.rows.slice(0, 8).map((r) => r[0] + ' → ' + r[ipoIdx]).join(' | '))
console.log('含「、」= ', insp.rows.filter((r) => (r[ipoIdx] || '').includes('、')).length, ' 带 ... = ', insp.rows.filter((r) => (r[ipoIdx] || '').endsWith('...')).length)
await shot('round-06-insp-rail')

await page.evaluate(() => {
  const btn = document.querySelector('.doc-select-rail .dsr-head-ops .dsr-coll[title="展开"]')
  if (btn) btn.click()
})
await page.waitForTimeout(1000)
const inspExp = await page.evaluate(() => {
  const rail = document.querySelector('.doc-select-rail.expanded')
  const r = rail?.getBoundingClientRect()
  const grid = rail?.querySelector('.dsr-grid')
  const rows = rail ? [...rail.querySelectorAll('.dsr-grid tbody tr')] : []
  const last = rows[rows.length - 1]?.getBoundingClientRect()
  return {
    expanded: !!rail,
    box: r ? { w: Math.round(r.width), h: Math.round(r.height) } : null,
    viewport: { w: window.innerWidth, h: window.innerHeight },
    rows: rows.length,
    lastRowVisible: last ? last.bottom <= window.innerHeight : null,
    gridScrolls: grid ? grid.scrollHeight > grid.clientHeight + 2 : null,
  }
})
console.log('=== ⑤ 来料检验单展开态 ===')
console.log(JSON.stringify(inspExp, null, 2))
await shot('round-06-insp-expanded')
await page.keyboard.press('Escape')
await page.waitForTimeout(600)

// ═════ 反证:采购订单左栏没有展开 ═════
await gotoSafe('#/panelx/list/PU_ORDER')
const pu = await page.evaluate(() => {
  const rail = document.querySelector('.doc-select-rail')
  return {
    hasRail: !!rail,
    headOps: rail ? [...rail.querySelectorAll('.dsr-head-ops .dsr-coll')].map((s) => s.getAttribute('title')) : [],
  }
})
console.log('=== ⑥ 反证:采购订单左栏 ===')
console.log(JSON.stringify(pu, null, 2))
await shot('round-06-pu-order-rail')

await task.finish({ keep: [] })
