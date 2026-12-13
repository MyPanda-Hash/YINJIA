/**
 * gen-many.mjs —— 极端样本:12 行明细 + 超长供应商名(2026-12-11)
 * 产出 dn-roll-many.html 到本目录;配合 round-04.mjs(量续页与抬头换行)。
 * 跑法:node D:\workspace\yinjia\tools\archive\_delivery-lian-dan-20261211\gen-many.mjs
 */
import fs from 'node:fs'
import path from 'node:path'

const REPO = 'D:/workspace/yinjia'
const OUT = import.meta.dirname

const captured = { html: '' }
function el(tag = 'div') {
  return {
    tagName: String(tag).toUpperCase(), id: '', innerHTML: '', textContent: '', children: [], style: {},
    appendChild(c) { this.children.push(c); if (c && c.id === 'yj-print-host') captured.html = c.innerHTML; return c },
    remove() {}, querySelectorAll() { return [] }, addEventListener() {},
  }
}
globalThis.document = { title: 'p', head: el('head'), body: el('body'), createElement: el, getElementById: () => null, addEventListener() {}, removeEventListener() {} }
globalThis.window = { addEventListener() {}, removeEventListener() {}, print() {} }
globalThis.requestAnimationFrame = (fn) => fn()
globalThis.alert = () => {}

const mod = await import('file:///' + REPO + '/frontend/src/business/print-formats.js')
const many = Array.from({ length: 12 }, (_, i) => ({
  物料编码: 'YJ-AJ-' + String(i + 1).padStart(3, '0'), 物料名称: 'PP棉' + i,
  规格型号: '63.1*69*149/44.5*49*149', 单位: '套', 数量: 800 + i, 金额: 1, 单价: 0.1,
  备注: '73件*132套', 预计到货日期: '2026-12-06',
}))
const longDoc = {
  单据编号: 'YJ-20261203-02', 单据日期: '2026-12-03', 供应商编码: 'YJ-AJ',
  供应商: '无锡安吉环保科技有限公司(高新区第二分厂扩建项目部)', 付款方式: '', 税率: 0,
}
await mod.printPuOrderNoAmount(longDoc, many, { paper: 'ROLL241' })
const html = `<!doctype html><html><head><meta charset="utf-8"></head><body>${captured.html}</body></html>`
fs.writeFileSync(path.join(OUT, 'dn-roll-many.html'), html, 'utf8')
console.log('dn-roll-many.html', html.length, 'chars')
