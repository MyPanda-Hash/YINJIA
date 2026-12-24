import test from 'node:test'
import assert from 'node:assert/strict'
import { inflateSync } from 'node:zlib'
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
    // 从 PDF 页面内容流核对实际绘图矩阵。PDF 原点在左下，右下预留也随卡面缩小。
    const streams = [...data.matchAll(/\nstream\n([\s\S]*?)\nendstream/g)]
    const card = inflateSync(Buffer.from(streams[0][1], 'latin1')).toString()
    const matrix = card.match(/([\d.]+) 0 0 ([\d.]+) ([\d.]+) ([\d.]+) cm/)
    assert.ok(matrix)
    const expected = [(w - 1) * 0.97, (h - 1) * 0.97, w * 0.015, h * 0.015 + 0.97]
    expected.forEach((mm, i) => assert.ok(Math.abs(Number(matrix[i + 1]) * 25.4 / 72 - mm) < 0.01))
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
