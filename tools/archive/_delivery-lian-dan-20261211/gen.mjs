/**
 * gen.mjs —— 用 document 桩 + **仓库真模块**生成 4 份纸面 HTML(2026-12-11)
 * 产出写入本脚本所在目录:dn-a4.html / dn-roll.html / po-a4.html / po-roll.html / merged-roll.html
 * 跑法:node D:\workspace\yinjia\tools\archive\_delivery-lian-dan-20261211\gen.mjs
 */
import fs from 'node:fs'
import path from 'node:path'

const REPO = 'D:/workspace/yinjia'
const OUT = import.meta.dirname // 产物就落在本目录(measure.mjs 从这里读)

const captured = { html: '' }
function el(tag = 'div') {
  const node = {
    tagName: String(tag).toUpperCase(), id: '', innerHTML: '', textContent: '', children: [], style: {},
    appendChild(c) {
      this.children.push(c)
      if (c && c.id === 'yj-print-host') captured.html = c.innerHTML
      return c
    },
    remove() {}, querySelectorAll() { return [] }, addEventListener() {},
  }
  return node
}
const head = el('head')
const body = el('body')
globalThis.document = {
  title: 'probe', head, body,
  createElement: el,
  getElementById: () => null,
  addEventListener() {}, removeEventListener() {},
}
globalThis.window = { addEventListener() {}, removeEventListener() {}, print() {} }
globalThis.requestAnimationFrame = (fn) => fn()
globalThis.alert = (m) => console.error('[alert]', m)

const mod = await import('file:///' + REPO + '/frontend/src/business/print-formats.js')

const doc = {
  单据编号: 'YJ-20261203-02', 单据日期: '2026-12-03', 供应商编码: 'YJ-AJ',
  供应商: '无锡安吉环保科技有限公司', 付款方式: '', 税率: 0,
}
const lines = [
  { 物料编码: 'YJ-AJ-003', 物料名称: 'PP棉', 规格型号: '63.1*69*149/44.5*49*149', 单位: '套', 数量: 9636, 金额: 1, 单价: 0.001, 备注: '73件*132套', 预计到货日期: '2026-12-06' },
]
const merged = [
  { 来源订单号: 'YJ-20261203-01', 物料编码: 'YJ-AJ-003', 物料名称: 'PP棉', 规格型号: '63.1*69*149/44.5*49*149', 单位: '套', 数量: 5000, 备注: '' },
  { 来源订单号: 'YJ-20261203-02', 物料编码: 'YJ-AJ-007', 物料名称: 'PP棉(加长)', 规格型号: '70*80*160', 单位: '套', 数量: 4636, 备注: '含赠品 36' },
]

const cases = [
  ['dn-a4.html', () => mod.printPuOrderNoAmount(doc, lines, {})],
  ['dn-roll.html', () => mod.printPuOrderNoAmount(doc, lines, { paper: 'ROLL241' })],
  ['po-a4.html', () => mod.printPuOrder(doc, lines, {})],
  ['po-roll.html', () => mod.printPuOrder(doc, lines, { paper: 'ROLL241' })],
  ['merged-roll.html', () => mod.printPuDeliveryNoteMerged(doc, merged, { paper: 'ROLL241' })],
]
for (const [name, fn] of cases) {
  captured.html = ''
  await fn()
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${name}</title></head><body>${captured.html}</body></html>`
  fs.writeFileSync(path.join(OUT, name), html, 'utf8')
  console.log(name, html.length, 'chars', /size:241mm 140mm/.test(html) ? '[联单档]' : '[A4 档]')
}
