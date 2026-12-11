/**
 * measure.mjs —— 联单档 / 窄纸兜底的收口测量(2026-12-11)
 *
 * 验三件事(全部走真实浏览器打印管线,不靠肉眼):
 *   ① 联单档是不是真的 241×140mm、1 页(Page.printToPDF + preferCSSPageSize,读 MediaBox);
 *   ② 内容高是否装得下 132mm 可印高;行表每格是否还是一行(规格列不能被挤成两行);
 *   ③ 窄纸兜底:A4 档把版面逐档压窄(190→120mm),横向溢出必须为 0(修复前 140mm 是 +53px)。
 *
 * 前置:`node gen.mjs`(同目录)生成 dn-a4/dn-roll/po-roll/merged-roll 四份纸面 HTML。
 * 跑法:
 *   ego-browser nodejs -e "await import('file:///D:/workspace/yinjia/tools/archive/_delivery-lian-dan-20261211/measure.mjs')"
 */
const BASE = 'file:///D:/workspace/yinjia/tools/archive/_delivery-lian-dan-20261211/'
const task = await taskSpace('print-lian-dan-verify')
const page = await task.newPage()
await page.goto('about:blank')
await page.cdp('Emulation.setEmulatedMedia', { media: 'print' })

const mm = (px) => Math.round(px * 25.4 / 96 * 10) / 10
const pxOf = (mmVal) => Math.round(mmVal / 25.4 * 96)

async function open(file, boxMm) {
  await page.goto(BASE + file, { timeout: 30000 })
  await page.waitForTimeout(350)
  if (boxMm) {
    await page.cdp('Emulation.setDeviceMetricsOverride', {
      width: pxOf(boxMm), height: 3000, deviceScaleFactor: 1, mobile: false,
    })
    await page.waitForTimeout(180)
  }
}

const probe = () => page.evaluate(() => {
  const range = (el) => { const r = document.createRange(); r.selectNodeContents(el); return Math.max(1, r.getClientRects().length) }
  const firstRow = [...document.querySelectorAll('table tbody tr')][0]
  const tds = firstRow ? [...firstRow.querySelectorAll('td')] : []
  return {
    contentH: Math.round(document.body.scrollHeight),
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    tableW: Math.round(document.querySelector('table').getBoundingClientRect().width),
    cols: [...document.querySelectorAll('table thead th')].map((t) => Math.round(t.getBoundingClientRect().width)),
    cellLines: tds.map(range),
    narrow: window.matchMedia('(max-width:700px)').matches,
  }
})

async function pdf(label) {
  const res = await page.cdp('Page.printToPDF', { printBackground: true, preferCSSPageSize: true })
  const latin = Buffer.from(res.data, 'base64').toString('latin1')
  const pages = (latin.match(/\/Type\s*\/Page[^s]/g) || []).length
  const box = (latin.match(/MediaBox\s*\[([^\]]+)\]/) || [])[1]
  const size = box.split(/\s+/).slice(2).map((n) => Math.round(Number(n) / 72 * 25.4))
  return { label, pages, size }
}

console.log('=== ① 联单档:纸张 / 页数 / 内容高 / 行表列宽 ===')
for (const [file, label] of [
  ['dn-a4.html', '送货单 A4 档'],
  ['dn-roll.html', '送货单 联单档'],
  ['po-roll.html', '采购订单 联单档'],
  ['merged-roll.html', '合单送货单 联单档'],
]) {
  const boxMm = file === 'dn-a4.html' ? 190 : 233
  await open(file, boxMm)
  const m = await probe()
  const p = await pdf(label)
  const oneLine = m.cellLines.every((n) => n === 1)
  console.log(
    label.padEnd(20),
    `页码=${p.pages}`, `${p.size[0]}×${p.size[1]}mm`,
    `内容高=${mm(m.contentH)}mm`,
    `表面宽=${mm(m.tableW)}mm`,
    `溢出=${m.scrollWidth - m.innerWidth}px`,
    `行格=${oneLine ? '全部一行' : m.cellLines.join('/')}`,
    `列宽=${m.cols.map(mm).join('/')}mm`)
}

console.log('')
console.log('=== ② 窄纸兜底:A4 档逐档压窄(修复前 140mm = +53px / 120mm = +204px)===')
for (const boxMm of [190, 170, 150, 140, 130, 120]) {
  await open('dn-a4.html', boxMm)
  const m = await probe()
  console.log(
    `${String(boxMm).padStart(4)}mm 版面`,
    `溢出=${String(m.scrollWidth - m.innerWidth).padStart(3)}px`,
    `兜底=${m.narrow ? 'ON ' : 'off'}`,
    `内容高=${mm(m.contentH)}mm`)
}

await task.finish({ keep: [] })
