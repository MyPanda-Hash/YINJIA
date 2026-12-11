const task = await taskSpace('wo-bom-sheet-20261211')
const page = task.page('p1')
const log = (...a) => console.log(...a)
const fs = await import('node:fs/promises')
const base = 'http://localhost:5173'

async function normalWin() {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await page.waitForTimeout(400)
  } catch (e) { log('restore skip: ' + e.message) }
}
async function autoLogin() {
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
  await page.waitForTimeout(5000)
}

await page.goto(base + '/#/prod/plan/woBomSheet', { timeout: 45000 })
await page.waitForTimeout(4000)
if (await page.evaluate(() => !!document.querySelector('input[placeholder*="账号"]'))) {
  log('5173 需要登录 ...')
  await autoLogin()
  await page.goto(base + '/#/prod/plan/woBomSheet', { timeout: 45000 })
  await page.waitForTimeout(3000)
}
await normalWin()
log('5173 工厂 =', await page.evaluate(() => (document.querySelector('.factory-name') || {}).innerText || ''))

await page.fill('.wbs-kw input', 'GD-2026-10-0229')
await page.waitForTimeout(200)
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.wbs-row button')].find((x) => (x.textContent || '').trim() === '查询')
  if (b) b.click()
})
await page.waitForTimeout(2800)
const rows = await page.evaluate(() => document.querySelectorAll('.wbs-table .el-table__body tbody tr').length)
log('行数 =', rows)
await page.evaluate(() => {
  const tr = [...document.querySelectorAll('.wbs-table .el-table__body tbody tr')][0]
  if (tr) tr.click()
})
await page.waitForTimeout(2200)

// 混料 → 拦截 window.print 拿真正要出纸的 HTML
await page.evaluate(() => {
  const tab = [...document.querySelectorAll('.wbs-tabs .el-tabs__item')].find((t) => (t.innerText || '').trim() === '混料')
  if (tab) tab.click()
})
await page.waitForTimeout(2600)
await page.evaluate(() => {
  window.__wbsPrinted = null
  window.print = () => {
    const host = document.getElementById('yj-print-host')
    window.__wbsPrinted = { html: host ? host.innerHTML : '' }
  }
  const b = document.querySelector('.wbs-print')
  if (b) b.click()
})
await page.waitForTimeout(2500)
const html = await page.evaluate(() => (window.__wbsPrinted || {}).html || '')
log('混料打印 HTML 长度 =', html.length, ' 含 flex 身份行 =', html.includes('wbs-cap-row'))
await fs.writeFile('C:/Users/vigna/ego/wo-bom-sheet-20261211/print-mix-5173.html', html, 'utf8')

// 80 行长表(真出纸同款 HTML)验分页 + 右对齐
const mod = await import('file:///D:/workspace/yinjia/frontend/src/business/woBomSheet.js')
const longRows = []
for (let i = 1; i <= 80; i++) {
  longRows.push({
    行序: String(i), 物料编号: 'YJ-KG-' + (1000 + i), 物料名称: '长名称测试原料' + i + '(验证续页不丢行)',
    规格型号: '80*35*184-长规格-' + i, 单位: 'kg', 添加比例: (i / 3).toFixed(2) + '%',
    标准用量: '0.' + (100000 + i), 应配量: (i * 1.2345).toFixed(4),
  })
}
const longSheet = {
  版式: 'A4_TABLE', 标题: '混料物料表',
  抬头: [
    { 标签: '工单号', 值: 'GD-2026-10-0229' }, { 标签: '行号', 值: '1' },
    { 标签: '成品', 值: 'C-95-43 1217项目/后置副龙头芯' }, { 标签: '半成品需求基数', 值: '24' },
  ],
  续页: { 左: 'GD-2026-10-0229 #1', 右: 'C-95-43 1217项目/后置副龙头芯 C-95-43**TB' },
  列: [
    { 标题: '行序', 键: '行序', 宽: 5, 对齐: 'center' },
    { 标题: '原料编码', 键: '物料编号', 宽: 13, 对齐: 'left' },
    { 标题: '原料名称', 键: '物料名称', 宽: 19, 对齐: 'left' },
    { 标题: '规格型号', 键: '规格型号', 宽: 16, 对齐: 'left' },
    { 标题: '单位', 键: '单位', 宽: 6, 对齐: 'center' },
    { 标题: '添加比例', 键: '添加比例', 宽: 9, 对齐: 'center' },
    { 标题: '单支标准用量', 键: '标准用量', 宽: 11, 对齐: 'right' },
    { 标题: '本工单应配量', 键: '应配量', 宽: 11, 对齐: 'right' },
  ],
}
const longHtml = mod.sheetHtml(longSheet, longRows)

const p2 = await task.newPage()
await p2.goto('about:blank', { timeout: 30000 })
await p2.evaluate((h) => {
  document.open()
  document.write('<!doctype html><html><head><meta charset="utf-8"></head><body>' + h + '</body></html>')
  document.close()
}, longHtml)
await p2.waitForTimeout(700)
const res = await p2.cdp('Page.printToPDF', { printBackground: true, preferCSSPageSize: true })
const buf = Buffer.from(res.data, 'base64')
await fs.writeFile('C:/Users/vigna/ego/wo-bom-sheet-20261211/print-long-80-5173.pdf', buf)
const t = buf.toString('latin1')
log('80 行 PDF:', JSON.stringify({ bytes: buf.length, pages: (t.match(/\/Type\s*\/Page[^s]/g) || []).length }))

await p2.close()
task.finish({ keep: [] })
