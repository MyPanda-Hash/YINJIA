/**
 * gen.mjs — 把三种纸面落成静态 HTML,交给 ego 浏览器肉眼/取数核对(2026-12-16)。
 * 口令:「供应商打印无金额送货单的时候不要交期要求那一行,有金额那一行保持不变」
 *   ⇒ ① 送货单(单张)② 送货单(合单)行表不应有「交期要求」列;③ 有金额(银嘉采购订单)必须还有。
 * mock 口径与 frontend/src/business/print-formats.test.js 完全一致(不起浏览器就能拿纸面 HTML)。
 */
import fs from 'node:fs'
import path from 'node:path'

const captured = { html: '' }
function makeEl(tag) {
  return {
    tagName: String(tag).toUpperCase(), id: '', innerHTML: '', textContent: '', style: {},
    children: [],
    appendChild(child) {
      this.children.push(child)
      if (child && child.id === 'yj-print-host') captured.html = child.innerHTML
      return child
    },
    remove() {},
    querySelectorAll: () => [],
  }
}
const head = makeEl('head')
const body = makeEl('body')
globalThis.document = {
  title: '', head, body,
  createElement: makeEl,
  getElementById: () => null,
  addEventListener() {}, removeEventListener() {},
}
globalThis.window = { addEventListener() {}, removeEventListener() {}, print() {} }
globalThis.requestAnimationFrame = (cb) => { cb(); return 1 }
globalThis.alert = () => {}

const { printPuOrder, printPuOrderNoAmount, printPuDeliveryNoteMerged } =
  await import('../../frontend/src/business/print-formats.js')

const doc = {
  单据编号: 'YJ-20261216-01',
  单据日期: '2026-12-16',
  供应商编码: 'YJ-HKB',
  供应商: '北京黑卡博净化材料有限公司',
  付款方式: '月结30天',
  交货日期: '2026-12-20',
}
const lines = [
  { 物料编码: 'YJ-HKB-001', 物料名称: '黑卡载银炭粉', 规格型号: 'RWAP6068', 单价: 120, 单位: 'kg',
    数量: 2000, 金额: 240000, 预计到货日期: '2026-12-18', 备注: '送303', '税率%': 13 },
  { 物料编码: 'YJ-HKB-002', 物料名称: '蜂窝活性炭', 规格型号: '100×100', 单价: 8.5, 单位: '个',
    数量: 500, 金额: 4250, 预计到货日期: '2026-12-19', 备注: '', '税率%': 13 },
]

const dir = import.meta.dirname
const wrap = (title, html) => '<!doctype html><html><head><meta charset="utf-8">'
  + `<title>${title}</title>`
  + '<style>html,body{margin:0;padding:0;background:#fff}'
  + 'body{font-family:"Microsoft YaHei","SimSun",sans-serif;padding:10mm}</style>'
  + '</head><body>' + html + '</body></html>'

const jobs = [
  ['a-noamount.html', '送货单-无金额', () => printPuOrderNoAmount(doc, lines, {})],
  ['b-merged.html', '送货单-合单', () => printPuDeliveryNoteMerged(doc,
    lines.map((l, i) => ({ ...l, 来源订单号: `YJ-20261216-0${i + 1}` })), {})],
  ['c-amount.html', '银嘉采购订单-有金额', () => printPuOrder(doc, lines, {})],
]

for (const [file, title, run] of jobs) {
  captured.html = ''
  await run()
  const out = path.join(dir, file)
  fs.writeFileSync(out, wrap(title, captured.html), 'utf8')
  const th = [...captured.html.matchAll(/<th>([^<]*)<\/th>/g)].map((m) => m[1])
  console.log(`${file}  bytes=${fs.statSync(out).size}  表头=${JSON.stringify(th)}`)
}
