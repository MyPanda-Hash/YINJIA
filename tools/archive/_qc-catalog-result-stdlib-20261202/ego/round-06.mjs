// 轮 06:必填拦截取证 + 标准库维护(增加/删除条目)
const task = await taskSpace('qc-catalog-result-20261202')
const page = task.page('p1')
const out = { steps: [] }
const shot = (n) => `C:/Users/Lenovo/ego/qc-catalog-result-20261202/${n}.png`
async function normalWindow() {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await page.waitForTimeout(300)
  } catch (e) { out.steps.push('restore skip:' + e.message) }
}

await page.goto('http://localhost:5173/#/panelx/list/QC_CATALOG', { timeout: 40000 })
await page.waitForTimeout(3500)
await normalWindow()

const rowsBefore = await page.evaluate(() => document.querySelectorAll('.cs-table tbody tr').length)

// ① 打开弹窗,不选 → 点「确定」
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.cs-act')].find((b) => (b.textContent || '').includes('完成检验'))
  if (btn) btn.click()
})
await page.waitForTimeout(1500)
await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => (d.textContent || '').includes('完成检验'))
  const btn = dlg && [...dlg.querySelectorAll('button')].find((b) => (b.textContent || '').includes('确定'))
  if (btn) btn.click()
})
await page.waitForTimeout(1200)
out.requiredGuard = await page.evaluate(() => ({
  messages: [...document.querySelectorAll('.el-message')].map((m) => (m.textContent || '').replace(/\s+/g, ' ').trim()),
  dialogOpen: !![...document.querySelectorAll('.el-dialog')].find((d) => (d.textContent || '').includes('完成检验')),
  rows: document.querySelectorAll('.cs-table tbody tr').length,
}))
out.requiredGuard.rowsBefore = rowsBefore
await page.screenshot({ path: shot('r06-01-required-warning') })

// ② 打开「⧉ 标准库维护」
await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => (d.textContent || '').includes('完成检验'))
  const lib = dlg && dlg.querySelector('.cs-lib-btn')
  if (lib) lib.click()
})
await page.waitForTimeout(1500)
out.libDialog = await page.evaluate(() => {
  const dlgs = [...document.querySelectorAll('.el-dialog')]
  const d = dlgs.find((x) => (x.textContent || '').includes('标准库维护'))
  if (!d) return { found: false, titles: dlgs.map((x) => (x.textContent || '').slice(0, 30)) }
  return {
    found: true,
    title: (d.querySelector('.el-dialog__title') || {}).textContent || '',
    rows: [...d.querySelectorAll('.el-table__body tr')].map((tr) => (tr.textContent || '').replace(/\s+/g, ' ').trim()),
    hasAddInput: !!d.querySelector('.slm-add input'),
  }
})
await page.screenshot({ path: shot('r06-02-stdlib-dialog') })

// ③ 新增一条探针条目(证明「可以增加」),随后原位验证下拉并删除
const PROBE = '让步接收（探针·待删）'
const added = await page.evaluate(async (probe) => {
  const token = localStorage.getItem('mes_token')
  const r = await fetch('/api/stdlib/list?lib=qc.catalog_result&all=1', { headers: { Authorization: `Bearer ${token}` } })
  const before = (await r.json()).data || []
  const add = await fetch('/api/stdlib/add', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ lib: 'qc.catalog_result', item: '默认', content: probe }),
  })
  const addJson = await add.json()
  const r2 = await fetch('/api/stdlib/list?lib=qc.catalog_result&all=1', { headers: { Authorization: `Bearer ${token}` } })
  const after = (await r2.json()).data || []
  const hit = after.find((x) => x.content === probe)
  return { before: before.map((x) => x.content), addHttp: add.status, addOk: addJson?.success ?? addJson?.code, afterPath: hit ? hit.id : null }
}, PROBE)
out.addEntry = added

// ④ 关掉维护窗,重开弹窗下拉:新条目应当出现(改完即时生效)
await page.evaluate(() => {
  const dlgs = [...document.querySelectorAll('.el-dialog')]
  const d = dlgs.find((x) => (x.textContent || '').includes('标准库维护'))
  const btn = d && [...d.querySelectorAll('button')].find((b) => (b.textContent || '').includes('关闭'))
  if (btn) btn.click()
})
await page.waitForTimeout(800)
await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => (d.textContent || '').includes('完成检验'))
  const btn = dlg && [...dlg.querySelectorAll('button')].find((b) => (b.textContent || '').includes('取消'))
  if (btn) btn.click()
})
await page.waitForTimeout(600)
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.cs-act')].find((b) => (b.textContent || '').includes('完成检验'))
  if (btn) btn.click()
})
await page.waitForTimeout(1500)
const box = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => (d.textContent || '').includes('完成检验'))
  const wrap = dlg && dlg.querySelector('.el-select__wrapper')
  if (!wrap) return null
  const r = wrap.getBoundingClientRect()
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
})
if (box) await page.mouse.click(box.x, box.y)
await page.waitForTimeout(1000)
out.optionsAfterAdd = await page.evaluate(() => {
  const lists = [...document.querySelectorAll('.el-select-dropdown')].filter((l) => l.offsetParent !== null)
  const items = [...lists.flatMap((l) => [...l.querySelectorAll('.el-select-dropdown__item')])]
  return items.map((i) => (i.textContent || '').trim())
})
await normalWindow()
await page.screenshot({ path: shot('r06-03-options-after-add') })

// ⑤ 清理:删掉探针条目(/stdlib/destroy 真删),库回到 2 条
out.cleanup = await page.evaluate(async (probe) => {
  const token = localStorage.getItem('mes_token')
  const list = await fetch('/api/stdlib/list?lib=qc.catalog_result&all=1', { headers: { Authorization: `Bearer ${token}` } })
  const rows = (await list.json()).data || []
  const hit = rows.find((x) => x.content === probe)
  if (!hit) return { destroy: 'not found' }
  const del = await fetch('/api/stdlib/destroy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ id: hit.id }),
  })
  const after = await fetch('/api/stdlib/list?lib=qc.catalog_result&all=1', { headers: { Authorization: `Bearer ${token}` } })
  const rest = (await after.json()).data || []
  return { http: del.status, deletedId: hit.id, remaining: rest.map((x) => x.content) }
}, PROBE)

// 收尾:关掉弹窗,避免留在半开状态
await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => (d.textContent || '').includes('完成检验'))
  const btn = dlg && [...dlg.querySelectorAll('button')].find((b) => (b.textContent || '').includes('取消'))
  if (btn) btn.click()
})
await page.waitForTimeout(600)
console.log(JSON.stringify(out, null, 2))
await task.finish({ keep: [] })
