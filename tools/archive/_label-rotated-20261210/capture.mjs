import fs from 'node:fs'
const captured = { html: '' }
function makeEl(tag) {
  return {
    tagName: String(tag).toUpperCase(), id: '', innerHTML: '', textContent: '', style: {}, children: [],
    appendChild(child) {
      this.children.push(child)
      if (child && child.id === 'yj-print-host') captured.html = child.innerHTML
      return child
    },
    remove() {},
  }
}
const head = makeEl('head'), body = makeEl('body')
globalThis.document = {
  title: '',
  head, body, createElement: makeEl,
  getElementById: () => null,
  addEventListener() {}, removeEventListener() {},
}
globalThis.window = { addEventListener() {}, removeEventListener() {}, print() {} }
globalThis.requestAnimationFrame = (cb) => { cb(); return 1 }
globalThis.alert = (m) => { console.error('ALERT', m) }
const { printProductCards } = await import('file:///D:/workspace/yinjia/frontend/src/business/print-formats.js')
await printProductCards([{ 编码: 'YJ-TS-004' }], { onDone: () => {} })
const html = '<!doctype html><meta charset="utf-8"><html><head></head><body style="margin:0">' + captured.html + '</body></html>'
fs.writeFileSync('D:/workspace/yinjia/_scratch/label-diag/card.html', html, 'utf8')
console.log('bytes', html.length)

