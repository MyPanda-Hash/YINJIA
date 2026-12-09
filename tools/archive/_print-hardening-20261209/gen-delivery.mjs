/**
 * 打样:把「送货单」打印层的 HTML 落成静态文件,交给浏览器(Edge headless)按 A4 渲染成 PNG。
 * 用途:2026-12-09 打印加固(1px→1.5px / 11px→12px / @page)前后的肉眼比对。
 * mock 口径与 frontend/src/business/print-formats.test.js 完全一致。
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

const { printPuOrderNoAmount } = await import('../../frontend/src/business/print-formats.js')

const doc = {
  单据编号: 'YJ-20261208-03',
  单据日期: '2026-12-08',
  供应商编码: 'YJ-HKB',
  供应商: '北京黑卡博净化材料有限公司',
  付款方式: '',
  交货日期: '2026-12-08',
}
const lines = [{
  物料编码: 'YJ-HKB-001',
  物料名称: '黑卡载银炭粉',
  规格型号: 'RWAP6068',
  单位: 'kg',
  数量: 2000,
  预计到货日期: '2026-12-08',
  备注: '送303',
  '税率%': 0,
}]

await printPuOrderNoAmount(doc, lines, {})

const out = path.join(import.meta.dirname, 'delivery.html')
fs.writeFileSync(out, '<!doctype html><html><head><meta charset="utf-8">'
  + '<title>送货单-YJ-20261208-03</title>'
  + '<style>html,body{margin:0;padding:0;background:#fff}'
  + 'body{font-family:"Microsoft YaHei","SimSun",sans-serif;padding:10mm}</style>'
  + '</head><body>' + captured.html + '</body></html>', 'utf8')
console.log('written:', out, 'bytes=', fs.statSync(out).size)
console.log('has @page:', captured.html.includes('@page'), '| 1.5px:', captured.html.includes('1.5px solid #000'),
  '| 12px:', captured.html.includes('font-size:12px'))
