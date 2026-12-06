// 切到测试库(重登 + 写回 localStorage) → 打开有行的分批送料弹窗 → 量列
const task = await taskSpace('bsd-gift-test-db')
const page = task.page('p1')
const PO = 'YJ-20261012-07'
const log = (...a) => console.log('[ego]', ...a)

await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 45000 })
await page.waitForTimeout(12000)

const sw = await page.evaluate(async () => {
  const r = await fetch('/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userName: 'admin', password: '123456', factory: 'YJ_TEST' }),
  })
  const j = await r.json()
  const tk = j?.data?.token
  if (!tk) return { ok: false, resp: JSON.stringify(j).slice(0, 200) }
  localStorage.setItem('mes_token', tk)
  localStorage.setItem('mes_factory', JSON.stringify({ code: 'YJ_TEST', name: 'YINJIA-MES·测试库' }))
  if (j?.data?.user) localStorage.setItem('mes_user', JSON.stringify(j.data.user))
  const payload = JSON.parse(atob(tk.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
  return { ok: true, factory: payload.factory }
})
log('切测试库:', JSON.stringify(sw))

await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 45000 })
await page.waitForTimeout(14000)

const seen = await page.evaluate(async (po) => {
  const tk = localStorage.getItem('mes_token')
  const r = await fetch('/api/px/batchFlow/lines', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tk },
    body: JSON.stringify({ sourcePanel: 'PU_ORDER', targetPanel: 'QC_RECV', sourceNo: po }),
  })
  const j = await r.json()
  const lines = j?.data?.lines || []
  return { status: r.status, lines: lines.length, kinds: lines.map((l) => l['rowKind']) }
}, PO)
log('接口确认(当前会话):', JSON.stringify(seen))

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
log('idx =', idx)
if (idx < 0) { log('未找到目标单'); await task.finish({ keep: [] }); process.exit(0) }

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

const r = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null).pop()
  const t = dlg?.querySelector('.el-table')
  if (!t) return { none: true }
  const ths = [...t.querySelectorAll('thead tr:first-child th')]
  const rows = [...t.querySelectorAll('tbody tr')]
  let inst = t.__vueParentComponent || t.parentElement?.__vueParentComponent
  let cols = null, hops = 0
  while (inst && hops < 10) {
    const cs = inst.store?.states?.columns
    if (cs) { cols = (Array.isArray(cs.value) ? cs.value : cs); break }
    inst = inst.parent; hops++
  }
  const tdIds = rows[0] ? [...rows[0].querySelectorAll('td')].map((td) => (td.className.match(/column_(\d+)/) || [])[1]) : []
  const colIds = cols ? cols.map((c) => String(c.id || '').replace('el-table_3_column_', '')) : []
  return {
    title: (dlg.querySelector('.el-dialog__title')?.textContent || '').trim(),
    th: ths.length,
    thTail: ths.slice(-3).map((x) => (x.textContent || '').replace(/\s+/g, '').trim()),
    rowCount: rows.length,
    tdPerRow: rows.map((tr) => tr.querySelectorAll('td').length),
    storeCols: cols ? cols.length : null,
    storeTail: cols ? cols.slice(-3).map((c) => `${String(c.label || '').replace(/\s+/g, '')}#${String(c.id || '').replace('el-table_3_column_', '')}`) : null,
    tdIds, colIds,
    missingInBody: colIds.filter((x) => !tdIds.includes(x)),
    cellsTail: rows[0] ? [...rows[0].querySelectorAll('td')].slice(-2).map((x) => (x.textContent || '').replace(/\s+/g, '').trim() || '空') : [],
  }
})
console.log(JSON.stringify(r, null, 2))
log('★ th == td ?', r.rowCount > 0 && r.tdPerRow.every((n) => n === r.th))
await task.finish({ keep: [] })
