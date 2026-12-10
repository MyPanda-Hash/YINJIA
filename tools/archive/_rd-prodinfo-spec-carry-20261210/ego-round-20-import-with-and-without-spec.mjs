const task = await taskSpace('prodinfo-spec-carry-20261210b')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/RD_PROD_INFO', { timeout: 30000 })
await page.waitForTimeout(4000)
try { const w = await page.cdp('Browser.getWindowForTarget', {}); if (w?.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } }); await page.waitForTimeout(400) } catch (e) {}

const openPick = () => page.evaluate(async () => {
  const els = [...document.querySelectorAll('div,span,a,button,label')]
    .filter((el) => (el.textContent || '').replace(/\s+/g, '') === '直接导入采购物料清单')
  els[els.length - 1]?.click()
  await new Promise((r) => setTimeout(r, 2000))
  return true
})

const pickOne = (code) => page.evaluate(async (code) => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => (d.querySelector('.el-dialog__title')?.textContent || '').includes('直接导入'))
  if (!dlg) return { err: 'no dialog' }
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const kw = [...dlg.querySelectorAll('input')].find((i) => (i.placeholder || '').includes('搜索'))
  setVal(kw, code)
  await new Promise((r) => setTimeout(r, 1200))
  const rows = [...dlg.querySelectorAll('.el-table__body tbody tr')]
  const hit = rows.find((tr) => (tr.textContent || '').includes(code))
  if (!hit) return { err: 'no hit', rows: rows.map((t) => (t.textContent || '').replace(/\s+/g, ' ').trim()).slice(0, 3) }
  const cb = hit.querySelector('input[type="checkbox"]')
  cb?.click()
  await new Promise((r) => setTimeout(r, 300))
  const ok = [...dlg.querySelectorAll('button')].find((b) => /^引用\(/.test((b.textContent || '').replace(/\s+/g, '')))
  ok?.click()
  await new Promise((r) => setTimeout(r, 1800))
  return { picked: hit.textContent.replace(/\s+/g, ' ').trim() }
}, code)

const grid = () => page.evaluate(() => {
  const t = [...document.querySelectorAll('table.rs-t')].find((x) => (x.textContent || '').includes('尺寸规格'))
  return [...t.querySelectorAll('textarea')].map((x) => x.value)
})

console.log('A) 引用「无规格」物料 YJ-KG-D09(档案 规格型号=NULL)')
await openPick()
console.log('  pick:', JSON.stringify(await pickOne('YJ-KG-D09')))
console.log('  grid:', JSON.stringify(await grid()))

console.log('B) 引用「有规格」物料 C-78-10')
await openPick()
console.log('  pick:', JSON.stringify(await pickOne('C-78-10')))
console.log('  grid:', JSON.stringify(await grid()))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/spec-carry-20261210/20-import-two.png' })
