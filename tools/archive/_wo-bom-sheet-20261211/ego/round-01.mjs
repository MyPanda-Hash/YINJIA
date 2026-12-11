const task = await taskSpace('wo-bom-sheet-20261211')
const page = task.page('p1')

const log = (...a) => console.log(...a)

// 复原窗口(否则偶发截图失败)
async function normalWin() {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) {
      await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    }
    await page.waitForTimeout(400)
  } catch (e) { log('restore skip: ' + e.message) }
}

const autoLogin = async () => {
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
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(4000)
}

await page.goto('http://127.0.0.1:8090/#/prod/plan/woBomSheet', { timeout: 40000 })
await page.waitForTimeout(3500)
if ((await page.url()).includes('login') || (await page.evaluate(() => !!document.querySelector('input[placeholder*="账号"]')))) {
  log('需要登录,自动登录 ...')
  await autoLogin()
  await page.goto('http://127.0.0.1:8090/#/prod/plan/woBomSheet', { timeout: 40000 })
  await page.waitForTimeout(3000)
}
await normalWin()

// ① 左栏菜单是否有入口(生产计划 → 工单物料表)
const menu = await page.evaluate(() => {
  const hit = [...document.querySelectorAll('*')].filter((el) => el.children.length === 0 && (el.textContent || '').trim() === '工单物料表')
  return { count: hit.length, inNav: hit.some((el) => !!el.closest('nav, aside, .el-menu, [class*="nav"], [class*="left"]')) }
})
log('菜单命中:', JSON.stringify(menu))

// ② 查工单 + 选行 + 预览
const api = async (path) => {
  const r = await page.evaluate(async (p) => {
    const token = (() => {
      for (const k of Object.keys(localStorage)) {
        const v = localStorage.getItem(k) || ''
        if (v.includes('token') || k.toLowerCase().includes('token')) return v
      }
      return ''
    })()
    return { token }
  }, path)
  return r
}

await page.fill('.wbs-kw input', 'GD-2026-10-0229')
await page.waitForTimeout(200)
await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').trim() === '查询')
  if (b) b.click()
})
await page.waitForTimeout(2500)

const rows = await page.evaluate(() =>
  [...document.querySelectorAll('.wbs-table .el-table__body tbody tr')].map((tr) =>
    [...tr.querySelectorAll('td')].map((td) => (td.innerText || '').replace(/\s+/g, ' ').trim())))
log('工单行数=', rows.length, JSON.stringify(rows))

// 点第一行(数据行,tr 第 2 行因为表头在 thead)
if (rows.length) {
  await page.evaluate(() => {
    const tr = document.querySelector('.wbs-table .el-table__body tbody tr')
    if (tr) tr.click()
  })
  await page.waitForTimeout(2000)
}

const asmPreview = await page.evaluate(() => {
  const paper = document.querySelector('.wbs-paper')
  if (!paper) return null
  const ths = [...paper.querySelectorAll('table.wbs-tb thead th')].map((t) => (t.innerText || '').trim())
  const bodyRows = [...paper.querySelectorAll('table.wbs-tb tbody tr')].map((tr) =>
    [...tr.querySelectorAll('td')].map((td) => (td.innerText || '').trim()))
  const head = [...paper.querySelectorAll('.wbs-head .f')].map((f) => (f.innerText || '').replace(/\s+/g, ' ').trim())
  const cap = (paper.querySelector('tr.wbs-cap') || {}).innerText || ''
  return {
    title: (paper.querySelector('.wbs-t') || {}).innerText || '',
    head,
    cap: cap.replace(/\s+/g, ' ').trim(),
    ths,
    bodyRows,
    printDisabled: !!document.querySelector('.wbs-print')?.disabled,
    hint: (document.querySelector('.wbs-hint') || {}).innerText || '',
  }
})
log('组装预览:', JSON.stringify(asmPreview))
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-bom-sheet-20261211/round-01-asm.png' })

// ③ 切「混料」页签
await page.evaluate(() => {
  const tab = [...document.querySelectorAll('.wbs-tabs .el-tabs__item')].find((t) => (t.innerText || '').trim() === '混料')
  if (tab) tab.click()
})
await page.waitForTimeout(2500)

const mixPreview = await page.evaluate(() => {
  const paper = document.querySelector('.wbs-paper')
  if (!paper) return null
  const ths = [...paper.querySelectorAll('table.wbs-tb thead th')].map((t) => (t.innerText || '').trim())
  const bodyRows = [...paper.querySelectorAll('table.wbs-tb tbody tr')].map((tr) =>
    [...tr.querySelectorAll('td')].map((td) => (td.innerText || '').trim()))
  const head = [...paper.querySelectorAll('.wbs-head .f')].map((f) => (f.innerText || '').replace(/\s+/g, ' ').trim())
  return {
    title: (paper.querySelector('.wbs-t') || {}).innerText || '',
    head,
    ths,
    bodyRows,
    semiSelected: (document.querySelector('.wbs-semi input') || {}).value || '',
    printDisabled: !!document.querySelector('.wbs-print')?.disabled,
    hint: (document.querySelector('.wbs-hint') || {}).innerText || '',
  }
})
log('混料预览:', JSON.stringify(mixPreview))
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-bom-sheet-20261211/round-01-mix.png' })

log('URL=', await page.url())
task.finish({ keep: [] })
