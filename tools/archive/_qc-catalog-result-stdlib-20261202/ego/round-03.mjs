// 轮 03:登录(工厂 = 测试库) → 打开待检验目录 → 完成检验弹窗取证
const task = await taskSpace('qc-catalog-result-20261202')
const page = task.page('p1')
const shot = (n) => `C:/Users/Lenovo/ego/qc-catalog-result-20261202/${n}.png`
const out = { steps: [] }

async function normalWindow() {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await page.waitForTimeout(400)
  } catch (e) { out.steps.push('restore skip: ' + e.message) }
}

await page.goto('http://localhost:5173/#/login', { timeout: 40000 })
await page.waitForTimeout(2500)
await normalWindow()

// ① 选登录工厂 = 测试库(测试库 107 行待检验,取证更充分)
const factoryInfo = await page.evaluate(() => {
  const inputs = [...document.querySelectorAll('input')]
  const inp = inputs.find((i) => i.type === 'text' && /YINJIA-MES/.test(i.value || ''))
  if (!inp) return { ok: false, values: inputs.map((i) => i.value) }
  const wrap = inp.closest('.el-select') || inp.parentElement
  wrap.click()
  return { ok: true, before: inp.value }
})
await page.waitForTimeout(900)
const picked = await page.evaluate(() => {
  const lists = [...document.querySelectorAll('.el-select-dropdown')].filter((d) => d.offsetParent !== null)
  const items = [...lists.flatMap((l) => [...l.querySelectorAll('.el-select-dropdown__item')])]
  const hit = items.find((i) => (i.textContent || '').includes('测试库'))
  if (hit) hit.click()
  return { items: items.map((i) => (i.textContent || '').trim()), picked: hit ? (hit.textContent || '').trim() : '' }
})
out.steps.push({ factoryInfo, picked })
await page.waitForTimeout(600)

// ② 账号/密码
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
await page.waitForTimeout(500)
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
  if (btn) btn.click()
})
await page.waitForTimeout(5000)
out.steps.push({ afterLogin: await page.evaluate(() => ({ hash: location.hash, hasLogin: /进入系统/.test(document.body.innerText || '') })) })

// ③ 打开待检验目录
await page.goto('http://localhost:5173/#/panelx/list/QC_CATALOG', { timeout: 40000 })
await page.waitForTimeout(4000)
await normalWindow()
out.table = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.cs-table tbody tr')]
  return {
    hash: location.hash,
    sheet: !!document.querySelector('.catalog-sheet'),
    rowCount: rows.length,
    firstRow: rows[0] ? [...rows[0].children].map((td) => (td.textContent || '').replace(/\s+/g, ' ').trim()).slice(0, 9) : null,
    completeButtons: [...document.querySelectorAll('.cs-act')].filter((b) => (b.textContent || '').includes('完成检验')).length,
    statusTags: [...document.querySelectorAll('.cs-status-tag')].slice(0, 4).map((t) => (t.textContent || '').trim()),
  }
})
await page.screenshot({ path: shot('r03-01-catalog') })

// ④ 打开第一行「完成检验」
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.cs-act')].find((b) => (b.textContent || '').includes('完成检验'))
  if (btn) btn.click()
})
await page.waitForTimeout(1500)
await normalWindow()
out.dialog = await page.evaluate(() => {
  const dlgs = [...document.querySelectorAll('.el-dialog')]
  const dlg = dlgs.find((d) => (d.textContent || '').includes('完成检验'))
  if (!dlg) return { found: false, dialogs: dlgs.map((d) => (d.textContent || '').slice(0, 60)) }
  const label = dlg.querySelector('.cs-dlg-label')
  const selInput = dlg.querySelector('.el-select input')
  return {
    found: true,
    labelText: (label ? label.textContent : '').trim(),
    labelHTML: label ? label.outerHTML : '',
    tip: (dlg.querySelector('.csd-tip') || {}).innerText || '',
    libBtn: (dlg.querySelector('.cs-lib-btn') || {}).textContent || '',
    selectValue: selInput ? selInput.value : '(no input)',
    placeholder: selInput ? selInput.placeholder : '',
  }
})
await page.screenshot({ path: shot('r03-02-dialog') })

// ⑤ 下拉候选(是否来自标准库)
await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => (d.textContent || '').includes('完成检验'))
  const sel = dlg && dlg.querySelector('.el-select')
  if (sel) sel.click()
})
await page.waitForTimeout(900)
out.options = await page.evaluate(() => {
  const lists = [...document.querySelectorAll('.el-select-dropdown')].filter((d) => d.offsetParent !== null)
  const items = [...lists.flatMap((l) => [...l.querySelectorAll('.el-select-dropdown__item')])]
  return items.map((i) => (i.textContent || '').trim())
})
await page.screenshot({ path: shot('r03-03-options') })

console.log(JSON.stringify(out, null, 2))
await task.finish({ keep: [] })
