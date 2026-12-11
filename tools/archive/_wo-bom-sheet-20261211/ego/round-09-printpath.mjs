const task = await taskSpace('wo-bom-sheet-20261211')
const page = task.page('p1')
const log = (...a) => console.log(...a)
const fs = await import('node:fs/promises')

async function normalWin() {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await page.waitForTimeout(400)
  } catch (e) { log('restore skip: ' + e.message) }
}

await page.goto('http://127.0.0.1:8090/#/prod/plan/woBomSheet', { timeout: 40000 })
await page.waitForTimeout(3000)
await normalWin()

// 查工单 → 选第 1 行
await page.fill('.wbs-kw input', 'GD-2026-10-0229')
await page.waitForTimeout(200)
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.wbs-row button')].find((x) => (x.textContent || '').trim() === '查询')
  if (b) b.click()
})
await page.waitForTimeout(2800)
await page.evaluate(() => {
  const tr = [...document.querySelectorAll('.wbs-table .el-table__body tbody tr')][0]
  if (tr) tr.click()
})
await page.waitForTimeout(2200)

// 拦 window.print:真跑一遍「打印」链路(含服务端验预览标识 + 本机纸面),
// 但不弹打印对话框,把 printInPage 挂到 body 的那份 HTML 拿走
const stub = async () => page.evaluate(() => {
  window.__wbsPrinted = null
  window.print = () => {
    const host = document.getElementById('yj-print-host')
    window.__wbsPrinted = {
      html: host ? host.innerHTML : '',
      chars: host ? host.innerHTML.length : 0,
      title: document.title,
    }
  }
})
const grab = async () => page.evaluate(() => window.__wbsPrinted)

// ① 组装
await stub()
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.wbs-print')][0]
  if (b) b.click()
})
await page.waitForTimeout(2500)
const asmPrint = await grab()
log('组装打印:', JSON.stringify({ chars: asmPrint?.chars, title: asmPrint?.title, err: (await page.evaluate(() => (document.querySelector('.wbs-msg-err') || {}).innerText || '')), ok: (await page.evaluate(() => (document.querySelector('.wbs-msg-ok') || {}).innerText || '')) }))
const asmHtml = asmPrint?.html || ''

// ② 混料
await page.evaluate(() => {
  const tab = [...document.querySelectorAll('.wbs-tabs .el-tabs__item')].find((t) => (t.innerText || '').trim() === '混料')
  if (tab) tab.click()
})
await page.waitForTimeout(2800)
await stub()
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.wbs-print')][0]
  if (b) b.click()
})
await page.waitForTimeout(2500)
const mixPrint = await grab()
log('混料打印:', JSON.stringify({ chars: mixPrint?.chars, title: mixPrint?.title, ok: await page.evaluate(() => (document.querySelector('.wbs-msg-ok') || {}).innerText || '') }))
const mixHtml = mixPrint?.html || ''
await fs.writeFile('C:/Users/vigna/ego/wo-bom-sheet-20261211/print-asm.html', asmHtml, 'utf8')
await fs.writeFile('C:/Users/vigna/ego/wo-bom-sheet-20261211/print-mix.html', mixHtml, 'utf8')

// ③ 把「真正要出纸的 HTML」原样塞进一个空白页,CDP 出 PDF 数页数
const p2 = await task.newPage()
async function toPdf(html, out) {
  await p2.goto('about:blank', { timeout: 30000 })
  await p2.evaluate((h) => {
    document.open()
    document.write('<!doctype html><html><head><meta charset="utf-8"></head><body>' + h + '</body></html>')
    document.close()
  }, html)
  await p2.waitForTimeout(700)
  const res = await p2.cdp('Page.printToPDF', { printBackground: true, preferCSSPageSize: true })
  const buf = Buffer.from(res.data, 'base64')
  await fs.writeFile(out, buf)
  const t = buf.toString('latin1')
  return { bytes: buf.length, pages: (t.match(/\/Type\s*\/Page[^s]/g) || []).length, hasA4: html.includes('@page{size:A4 portrait') }
}
log('组装表 PDF:', JSON.stringify(await toPdf(asmHtml, 'C:/Users/vigna/ego/wo-bom-sheet-20261211/print-asm.pdf')))
log('混料表 PDF:', JSON.stringify(await toPdf(mixHtml, 'C:/Users/vigna/ego/wo-bom-sheet-20261211/print-mix.pdf')))

// ④ 80 行长表(验续页):用前端同一模块造数
const mod = await import('file:///D:/workspace/yinjia/frontend/src/business/woBomSheet.js')
const longSheet = {
  版式: 'A4_TABLE',
  标题: '混料物料表',
  抬头: [
    { 标签: '工单号', 值: 'GD-2026-10-0229' },
    { 标签: '行号', 值: '1' },
    { 标签: '成品', 值: 'C-95-43 1217项目/后置副龙头芯' },
    { 标签: '半成品需求基数', 值: '24' },
  ],
  续页: { 左: 'GD-2026-10-0229 #1', 右: 'C-95-43 1217项目/后置副龙头芯 C-95-43**TB' },
  列: mixPrint && mixHtml.includes('本工单应配量')
    ? [
      { 标题: '行序', 键: '行序', 宽: 5, 对齐: 'center' },
      { 标题: '原料编码', 键: '物料编号', 宽: 13, 对齐: 'left' },
      { 标题: '原料名称', 键: '物料名称', 宽: 19, 对齐: 'left' },
      { 标题: '规格型号', 键: '规格型号', 宽: 16, 对齐: 'left' },
      { 标题: '单位', 键: '单位', 宽: 6, 对齐: 'center' },
      { 标题: '添加比例', 键: '添加比例', 宽: 9, 对齐: 'center' },
      { 标题: '单支标准用量', 键: '标准用量', 宽: 11, 对齐: 'right' },
      { 标题: '本工单应配量', 键: '应配量', 宽: 11, 对齐: 'right' },
    ]
    : [],
}
const longRows = []
for (let i = 1; i <= 80; i++) {
  longRows.push({
    行序: String(i), 物料编号: 'YJ-KG-' + (1000 + i), 物料名称: '长名称测试原料' + i + '(验证续页不丢行)',
    规格型号: '80*35*184-长规格-' + i, 单位: 'kg', 添加比例: (i / 3).toFixed(2) + '%',
    标准用量: '0.' + (100000 + i), 应配量: (i * 1.2345).toFixed(4),
  })
}
const longHtml = mod.sheetHtml(longSheet, longRows)
log('80 行长表 PDF:', JSON.stringify(await toPdf(longHtml, 'C:/Users/vigna/ego/wo-bom-sheet-20261211/print-long-80.pdf')))

await p2.close()
task.finish({ keep: [] })
