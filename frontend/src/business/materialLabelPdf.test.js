import test from 'node:test'
import assert from 'node:assert/strict'
import QRCode from 'qrcode'
import { assembleLabelPdf } from './materialLabelPdf.js'

for (const [paper, w, h] of [['75x100', 75, 100], ['100x75', 100, 75]]) {
  test('材料码 PDF 一张一页、按实际尺寸打印，整箱复用图片、尾箱独立 ' + paper, async () => {
    const rendered = []
    const pdf = await assembleLabelPdf(['full', 'full', 'tail', 'full'], paper, html => {
      rendered.push(html)
      return QRCode.toDataURL(html)
    })
    assert.deepEqual(rendered, ['full', 'tail'])
    assert.equal(pdf.type, 'application/pdf')
    const data = Buffer.from(await pdf.arrayBuffer()).toString('latin1')
    const pages = [...data.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)]
    assert.equal(pages.length, 4)
    for (const [, width, height] of pages) {
      assert.ok(Math.abs(width * 25.4 / 72 - w) < 0.01)
      assert.ok(Math.abs(height * 25.4 / 72 - h) < 0.01)
    }
    assert.match(data, /\/PrintScaling \/None/)
    assert.match(data, /\/PickTrayByPDFSize true/)
    assert.doesNotMatch(data, /supplierPrint|\/URI\b/)
  })
}
test('空单和渲染失败均不输出空白或缺页的 PDF', async () => {
  await assert.rejects(assembleLabelPdf([], '75x100'), /No labels/)
  await assert.rejects(assembleLabelPdf(['full', 'tail'], '75x100', async key => {
    if (key === 'tail') throw new Error('bad card')
    return QRCode.toDataURL(key)
  }), /bad card/)
})
