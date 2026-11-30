/**
 * round-02.mjs — 换成电脑端(?mobile=0)再验一次左栏取数与展开(2026-12-02)
 *
 * round-01 发现:ego 的 profile 里 localStorage 还留着上一轮手机端实验的 mobile 标记
 * ⇒ 5173 走进「手机扫码」外壳,面板配置没下发给 PanelxList(左栏标题只剩「选择」、共有数据 0 条)。
 * 本轮:URL 带 ?mobile=0(优先级高于 localStorage)+ 清掉那个键,重走两张单。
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
      headOps: [...rail.querySelectorAll('.dsr-head-ops .dsr-coll')].map((s) => s.getAttribute('title')),
      count: (rail.querySelector('.dsr-count')?.textContent || '').trim(),
    }
  })
}

// 清掉手机端标记,再按电脑端重进
await page.goto('http://localhost:5173/?mobile=0#/login', { timeout: 40000 })
await page.waitForTimeout(1500)
const cleared = await page.evaluate(() => {
  const hit = []
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    if (/mobile/i.test(k)) { hit.push(k + '=' + localStorage.getItem(k)); }
  }
  return hit
})
console.log('localStorage 里与 mobile 相关的键 =', cleared)

await page.goto('http://localhost:5173/?mobile=0#/panelx/list/QC_RECV', { timeout: 40000 })
await page.waitForTimeout(2000)
await loginIfNeeded()
await page.goto('http://localhost:5173/?mobile=0#/panelx/list/QC_RECV', { timeout: 40000 })
await page.waitForTimeout(4000)
await page.waitForSelector('.doc-select-rail .dsr-grid table', { timeout: 25000 })

const env = await page.evaluate(() => ({
  hash: location.hash,
  hasLeftNav: !!document.querySelector('.leftnav'),
  navGroups: [...document.querySelectorAll('.nav-scroll .nav-group')].map((g) => (g.textContent || '').trim()).slice(0, 12),
  factory: (document.querySelector('.topbar')?.innerText || '').slice(0, 80),
}))
console.log('=== 环境 ===')
console.log(JSON.stringify(env, null, 2))

const recv = await railTable()
console.log('=== ① 送料暂收单左栏(QC_RECV)===')
console.log(JSON.stringify({ heads: recv.heads, title: recv.railTitle, count: recv.count, headOps: recv.headOps, rowCount: recv.rows.length }, null, 2))
const poIdx = recv.heads.indexOf('采购订单号')
const poCells = recv.rows.map((r) => r[0] + ' → ' + r[poIdx])
console.log('前 15 行采购订单号:\n' + poCells.slice(0, 15).join('\n'))
console.log('含「、」的格子 =', recv.rows.filter((r) => (r[poIdx] || '').includes('、')).length)
console.log('以 ... 结尾的格子 =', recv.rows.filter((r) => (r[poIdx] || '').endsWith('...')).length)
await shot('round-02-recv-rail')

// 展开取证
await page.evaluate(() => {
  const btn = document.querySelector('.doc-select-rail .dsr-head-ops .dsr-coll[title="展开"]')
  if (btn) btn.click()
})
await page.waitForTimeout(900)
const expanded = await page.evaluate(() => {
  const rail = document.querySelector('.doc-select-rail.expanded')
  const r = rail?.getBoundingClientRect()
  const rows = rail ? [...rail.querySelectorAll('.dsr-grid tbody tr')] : []
  const grid = rail?.querySelector('.dsr-grid')
  const last = rows[rows.length - 1]?.getBoundingClientRect()
  return {
    expanded: !!rail,
    teleportedToBody: rail ? rail.parentElement === document.body : false,
    box: r ? { w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top), left: Math.round(r.left) } : null,
    viewport: { w: window.innerWidth, h: window.innerHeight },
    backdrop: !!document.querySelector('.dsr-backdrop'),
    rowCount: rows.length,
    allRowsVisible: last ? last.bottom <= window.innerHeight : null,
    gridScrolls: grid ? grid.scrollHeight > grid.clientHeight + 2 : null,
    bodyOverflow: document.body.style.overflow,
    headOps: rail ? [...rail.querySelectorAll('.dsr-head-ops .dsr-coll')].map((s) => s.getAttribute('title')) : [],
  }
})
console.log('=== ②③ 送料暂收单展开态 ===')
console.log(JSON.stringify(expanded, null, 2))
await shot('round-02-recv-expanded')

// 点第 2 行:大窗收起 + 切单
const beforeActive = await page.evaluate(() => (document.querySelector('.dsr-grid tbody tr.active td')?.textContent || '').trim())
await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.doc-select-rail.expanded .dsr-grid tbody tr')]
  if (rows[1]) rows[1].click()
})
await page.waitForTimeout(1800)
const afterPick = await page.evaluate(() => ({
  stillExpanded: !!document.querySelector('.doc-select-rail.expanded'),
  backdrop: !!document.querySelector('.dsr-backdrop'),
  bodyOverflow: document.body.style.overflow,
  activeNo: (document.querySelector('.dsr-grid tbody tr.active td')?.textContent || '').trim(),
  // 纸面表头里的「单据编号」输入框(限定在右侧单据区,别读到左栏)
  sheetNo: (() => {
    const main = document.querySelector('.doc-rail-main') || document.querySelector('.approval-layout')
    if (!main) return ''
    const inputs = [...main.querySelectorAll('input')]
    const hit = inputs.find((i) => /^SL-|^IJ-/.test(i.value || ''))
    return hit ? hit.value : ''
  })(),
}))
console.log('=== ④ 点行之后 ===')
console.log(JSON.stringify({ beforeActive, ...afterPick }, null, 2))
await shot('round-02-recv-after-pick')

// 再展开 → ESC 关
await page.evaluate(() => {
  const btn = document.querySelector('.doc-select-rail .dsr-head-ops .dsr-coll[title="展开"]')
  if (btn) btn.click()
})
await page.waitForTimeout(700)
await page.keyboard.press('Escape')
await page.waitForTimeout(600)
console.log('=== ⑤ ESC 之后 ===')
console.log(JSON.stringify(await page.evaluate(() => ({
  stillExpanded: !!document.querySelector('.doc-select-rail.expanded'),
  bodyOverflow: document.body.style.overflow,
})), null, 2))

// 来料检验单
await page.goto('http://localhost:5173/?mobile=0#/panelx/list/QC_INSP', { timeout: 40000 })
await page.waitForTimeout(4000)
await page.waitForSelector('.doc-select-rail .dsr-grid table', { timeout: 25000 })
const insp = await railTable()
console.log('=== ⑥ 来料检验单左栏(QC_INSP)===')
console.log(JSON.stringify({ heads: insp.heads, title: insp.railTitle, count: insp.count, headOps: insp.headOps, rowCount: insp.rows.length }, null, 2))
const ipoIdx = insp.heads.indexOf('采购订单号')
console.log('采购订单号样例:', insp.rows.slice(0, 6).map((r) => r[0] + ' → ' + r[ipoIdx]))
await shot('round-02-insp-rail')

await page.evaluate(() => {
  const btn = document.querySelector('.doc-select-rail .dsr-head-ops .dsr-coll[title="展开"]')
  if (btn) btn.click()
})
await page.waitForTimeout(900)
const inspExpanded = await page.evaluate(() => {
  const rail = document.querySelector('.doc-select-rail.expanded')
  const r = rail?.getBoundingClientRect()
  const rows = rail ? [...rail.querySelectorAll('.dsr-grid tbody tr')] : []
  const last = rows[rows.length - 1]?.getBoundingClientRect()
  const grid = rail?.querySelector('.dsr-grid')
  return {
    expanded: !!rail,
    box: r ? { w: Math.round(r.width), h: Math.round(r.height) } : null,
    viewport: { w: window.innerWidth, h: window.innerHeight },
    rowCount: rows.length,
    allRowsVisible: last ? last.bottom <= window.innerHeight : null,
    gridScrolls: grid ? grid.scrollHeight > grid.clientHeight + 2 : null,
  }
})
console.log('=== ⑥ 来料检验单展开态(本页全部行是否一眼看全)===')
console.log(JSON.stringify(inspExpanded, null, 2))
await shot('round-02-insp-expanded')

await task.finish({ keep: [] })
