const task = await taskSpace('prodinfo-spec-carry-20261210')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/RD_PROD_INFO', { timeout: 30000 })
await page.waitForTimeout(4000)
try { const w = await page.cdp('Browser.getWindowForTarget', {}); if (w?.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } }); await page.waitForTimeout(400) } catch (e) {}

await page.evaluate(() => {
  const els = [...document.querySelectorAll('div,span,a,button,label')]
    .filter((el) => (el.textContent || '').replace(/\s+/g, '') === '直接导入采购物料清单')
  els[els.length - 1]?.click()
})
await page.waitForTimeout(2500)

const res = await page.evaluate(async () => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => (d.querySelector('.el-dialog__title')?.textContent || '').includes('直接导入'))
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const kw = [...dlg.querySelectorAll('input')].find((i) => (i.placeholder || '').includes('搜索'))
  setVal(kw, 'YJ-KBL-012')
  await new Promise((r) => setTimeout(r, 1500))
  const rows = [...dlg.querySelectorAll('.el-table__body tbody tr')]
  const out = { n: rows.length, texts: rows.slice(0, 3).map((tr) => (tr.textContent || '').replace(/\s+/g, ' ').trim()) }
  const hit = rows.find((tr) => (tr.textContent || '').includes('YJ-KBL-012'))
  if (hit) {
    const cb = hit.querySelector('input[type="checkbox"]')
    cb?.click()
    out.picked = !!cb
    out.checked = cb?.checked
  }
  return out
})
console.log('SEARCH', JSON.stringify(res))
await page.waitForTimeout(800)
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/spec-carry-20261210/12-picked.png' })

const res2 = await page.evaluate(async () => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => (d.querySelector('.el-dialog__title')?.textContent || '').includes('直接导入'))
  const btns = [...dlg.querySelectorAll('button')].map((b) => (b.textContent || '').replace(/\s+/g, ''))
  const ok = [...dlg.querySelectorAll('button')].find((b) => /^引用\(/.test((b.textContent || '').replace(/\s+/g, '')))
  ok?.click()
  return { btns }
})
console.log('CONFIRM', JSON.stringify(res2))
await page.waitForTimeout(2500)
const after = await page.evaluate(() => {
  const t = [...document.querySelectorAll('table.rs-t')].find((x) => (x.textContent || '').includes('尺寸规格'))
  const tas = [...t.querySelectorAll('textarea')]
  return { n: tas.length, vals: tas.map((x) => x.value) }
})
console.log('AFTER', JSON.stringify(after))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/spec-carry-20261210/13-after-import.png' })
