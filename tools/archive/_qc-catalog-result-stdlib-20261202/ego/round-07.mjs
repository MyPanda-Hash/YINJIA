// 轮 07:「⧉ 标准库维护」弹窗本身(看懂界面 + 用界面自己的输入框新增一条,再清理)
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
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.cs-act')].find((b) => (b.textContent || '').includes('完成检验'))
  if (btn) btn.click()
})
await page.waitForTimeout(1400)
await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => (d.textContent || '').includes('完成检验'))
  const lib = dlg && dlg.querySelector('.cs-lib-btn')
  if (lib) lib.click()
})
await page.waitForTimeout(1600)
out.libDialog = await page.evaluate(() => {
  const dlgs = [...document.querySelectorAll('.el-dialog')]
  const d = dlgs.find((x) => {
    const t = (x.querySelector('.el-dialog__title') || {}).textContent || ''
    return t.includes('标准库维护')
  })
  if (!d) return { found: false, titles: dlgs.map((x) => (x.querySelector('.el-dialog__title') || {}).textContent) }
  return {
    found: true,
    title: (d.querySelector('.el-dialog__title') || {}).textContent,
    tip: (d.querySelector('.slm-tip') || {}).textContent || '',
    addPlaceholder: (d.querySelector('.slm-add input') || {}).placeholder || '',
    rows: [...d.querySelectorAll('.el-table__body tr')].map((tr) => (tr.textContent || '').replace(/\s+/g, ' ').trim()),
    buttons: [...d.querySelectorAll('button')].map((b) => (b.textContent || '').trim()).filter(Boolean),
  }
})
await page.screenshot({ path: shot('r07-01-stdlib-dialog') })

// 用界面自己的「新增条目」输入框 + 「加入标准库」按钮新增(证明用户点得出来)
const PROBE = '让步接收（界面探针·待删）'
await page.evaluate((probe) => {
  const d = [...document.querySelectorAll('.el-dialog')].find((x) => ((x.querySelector('.el-dialog__title') || {}).textContent || '').includes('标准库维护'))
  const inp = d && d.querySelector('.slm-add input')
  if (!inp) return
  const setVal = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setVal.call(inp, probe)
  inp.dispatchEvent(new Event('input', { bubbles: true }))
  inp.dispatchEvent(new Event('change', { bubbles: true }))
  const btn = [...d.querySelectorAll('button')].find((b) => (b.textContent || '').includes('加入标准库'))
  if (btn) btn.click()
}, PROBE)
await page.waitForTimeout(2000)
out.afterUiAdd = await page.evaluate(() => {
  const d = [...document.querySelectorAll('.el-dialog')].find((x) => ((x.querySelector('.el-dialog__title') || {}).textContent || '').includes('标准库维护'))
  return {
    rows: d ? [...d.querySelectorAll('.el-table__body tr')].map((tr) => (tr.textContent || '').replace(/\s+/g, ' ').trim()) : null,
    messages: [...document.querySelectorAll('.el-message')].map((m) => (m.textContent || '').replace(/\s+/g, ' ').trim()),
  }
})
await normalWindow()
await page.screenshot({ path: shot('r07-02-after-ui-add') })

// 清理探针条目(真删),并复核库回到 2 条
out.cleanup = await page.evaluate(async (probe) => {
  const token = localStorage.getItem('mes_token')
  const list = await fetch('/api/stdlib/list?lib=qc.catalog_result&all=1', { headers: { Authorization: `Bearer ${token}` } })
  const rows = (await list.json()).data || []
  const hit = rows.find((x) => x.content === probe)
  if (!hit) return { found: false, rows: rows.map((x) => x.content) }
  const del = await fetch('/api/stdlib/destroy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ id: hit.id }),
  })
  const after = await fetch('/api/stdlib/list?lib=qc.catalog_result&all=1', { headers: { Authorization: `Bearer ${token}` } })
  return { http: del.status, deletedId: hit.id, remaining: ((await after.json()).data || []).map((x) => x.content) }
}, PROBE)

await page.evaluate(() => {
  const dlgs = [...document.querySelectorAll('.el-dialog')]
  for (const d of dlgs) {
    const btn = [...d.querySelectorAll('button')].find((b) => (b.textContent || '').includes('关闭') || (b.textContent || '').includes('取消'))
    if (btn) btn.click()
  }
})
await page.waitForTimeout(600)
console.log(JSON.stringify(out, null, 2))
await task.finish({ keep: [] })
