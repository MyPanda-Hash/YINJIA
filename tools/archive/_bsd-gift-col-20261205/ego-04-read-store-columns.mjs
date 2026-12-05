// dev 复现 + 读 el-table 内部列状态:header 用的列集 vs body 用的列集
const task = await taskSpace('bsd-gift-rootcause')
const page = task.page('p1')
const PO = 'YJ-20261012-07'
const log = (...a) => console.log('[ego]', ...a)

await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 45000 })
await page.waitForTimeout(14000)

// 登录(如需)
if (await page.evaluate(() => !!document.querySelector('input[placeholder*="账号"]'))) {
  await page.evaluate(() => {
    const set = (el, v) => {
      if (!el) return
      const d = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')
      d.set.call(el, v)
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const ins = [...document.querySelectorAll('input')]
    set(ins.find((i) => (i.placeholder || '').includes('账号')), 'admin')
    set(ins.find((i) => (i.placeholder || '').includes('密码')), '123456')
    ;[...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))?.click()
  })
  await page.waitForTimeout(9000)
}

// 切到测试库(右上角菜单)
const factoryText = await page.evaluate(() => {
  const el = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && /YINJIA-MES/.test((e.textContent || '').replace(/\s+/g, ' ').trim()))
  return el ? (el.textContent || '').replace(/\s+/g, ' ').trim() : ''
})
log('当前工厂:', factoryText)

if (factoryText && !factoryText.includes('测试')) {
  await page.evaluate(() => {
    const el = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && /YINJIA-MES/.test((e.textContent || '').replace(/\s+/g, ' ').trim()))
    if (el) (el.closest('.el-dropdown') || el.parentElement).click()
  })
  await page.waitForTimeout(1500)
  const items = await page.evaluate(() => [...document.querySelectorAll('.el-dropdown-menu__item, .el-popper li, .el-popper a')]
    .filter((e) => e.offsetParent !== null).map((e) => (e.textContent || '').replace(/\s+/g, ' ').trim()))
  log('菜单:', JSON.stringify(items).slice(0, 300))
  const ok = await page.evaluate(() => {
    const list = [...document.querySelectorAll('.el-dropdown-menu__item, .el-popper li, .el-popper a')].filter((e) => e.offsetParent !== null)
    const hit = list.find((e) => /测试库/.test(e.textContent || ''))
    if (!hit) return false
    hit.click()
    return true
  })
  log('切测试库:', ok)
  await page.waitForTimeout(10000)
}

await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 45000 })
await page.waitForTimeout(12000)

// 查询面板过滤到目标单
await page.evaluate(() => document.querySelector('.toolbar-query-btn')?.click())
await page.waitForTimeout(3500)
await page.evaluate((po) => {
  const dlg = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null).pop()
  const all = [...dlg.querySelectorAll('*')]
  const li = all.findIndex((e) => e.children.length === 0 && (e.textContent || '').replace(/\s+/g, '').trim() === '单据编号')
  let input = null
  for (let i = li + 1; i < all.length; i++) if (all[i].tagName === 'INPUT') { input = all[i]; break }
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  set.call(input, po)
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
}, PO)
await page.waitForTimeout(1200)
await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null).pop()
  const norm = (s) => (s || '').replace(/\s+/g, '')
  ;[...dlg.querySelectorAll('button')].find((b) => norm(b.textContent) === '查询')?.click()
})
await page.waitForTimeout(9000)

const idx = await page.evaluate((po) => [...document.querySelectorAll('tbody tr')]
  .findIndex((tr) => [...tr.querySelectorAll('td')].some((td) => (td.textContent || '').trim() === po)), PO)
log('目标行索引 =', idx)
if (idx < 0) { log('未找到目标单(可能没切到测试库)'); await task.finish({ keep: [] }); process.exit(0) }

await page.evaluate((i) => {
  const tr = document.querySelectorAll('tbody tr')[i]
  const inp = tr.querySelector('.el-checkbox__original, input[type=checkbox]')
  if (!inp || !inp.checked) tr.querySelector('.el-checkbox__inner')?.click()
}, idx)
await page.waitForTimeout(2000)
const sel = `tbody tr:nth-of-type(${idx + 1}) td:nth-of-type(2)`
try { await page.click(sel, { timeout: 7000 }) } catch (e) {
  const box = await page.evaluate((s) => {
    const el = document.querySelector(s)
    const r = el.getBoundingClientRect()
    return { x: r.left + 60, y: r.top + r.height / 2 }
  }, sel)
  await page.cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 })
  await page.cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 })
}
await page.waitForTimeout(1500)
await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, '')
  const span = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && norm(e.textContent) === '生单')
  ;(span?.closest('.el-dropdown') || span?.parentElement)?.click()
})
await page.waitForTimeout(12000)

const probe = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null).pop()
  if (!dlg) return { none: true }
  const tables = [...dlg.querySelectorAll('.el-table')]
  const out = []
  for (const t of tables) {
    const ths = [...t.querySelectorAll('thead tr:first-child th')].map((x) => (x.textContent || '').replace(/\s+/g, '').trim())
    const rows = [...t.querySelectorAll('tbody tr')]
    const per = rows.map((tr) => tr.querySelectorAll('td').length)
    // 找 el-table 组件实例:从 DOM 往上找带 store.states.columns 的组件
    let inst = t.__vueParentComponent || t.parentElement?.__vueParentComponent
    let cols = null, hops = 0
    while (inst && hops < 10) {
      if (inst.store && inst.store.states && inst.store.states.columns) {
        const list = inst.store.states.columns.value || inst.store.states.columns
        cols = (Array.isArray(list) ? list : []).map((c) => ({
          id: c.id, type: c.type, prop: c.property || '(无)',
          label: String(c.label || '').replace(/\s+/g, ''), w: c.width,
          hasRender: typeof c.renderCell === 'function', hidden: !!c.hidden,
        }))
        break
      }
      inst = inst.parent
      hops++
    }
    out.push({ th: ths.length, ths: ths.slice(-3), rowCount: rows.length, per: per.slice(0, 4), cols, hops })
  }
  return { title: (dlg.querySelector('.el-dialog__title')?.textContent || '').trim(), tables: out }
})
console.log(JSON.stringify(probe, null, 2))
await task.finish({ keep: [] })
