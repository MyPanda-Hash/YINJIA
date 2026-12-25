import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
import { assembleLabelPdf } from './materialLabelPdf.js'

const font = readFileSync(new URL('../../../backend/src/main/resources/fonts/NotoSansSC-Regular.ttf', import.meta.url), 'base64')
const fields = [['数量', '数　　量'], ['规格', '物料规格']]
const generate = (cards, paper) => assembleLabelPdf(cards, fields, () => 'YINJIA LABEL TEST', paper, font)

for (const [paper, w, h] of [['75x100', 75, 100], ['100x75', 100, 75]]) {
  test('材料码保留文字、实线、矢量二维码，整箱与尾箱逐页打印 ' + paper, async () => {
    const full = { 数量: 10, 规格: '试打样张' }
    const pdf = generate([full, full, { 数量: 1, 规格: '长规格'.repeat(12) }, full], paper)
    assert.equal(pdf.type, 'application/pdf')
    const data = Buffer.from(await pdf.arrayBuffer()).toString('latin1')
    const pages = [...data.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)]
    assert.equal(pages.length, 4)
    for (const [, width, height] of pages) {
      assert.ok(Math.abs(width * 25.4 / 72 - w) < 0.01)
      assert.ok(Math.abs(height * 25.4 / 72 - h) < 0.01)
    }
    const streams = [...data.matchAll(/\nstream\n([\s\S]*?)\nendstream/g)].slice(0, 4)
      .map(m => inflateSync(Buffer.from(m[1], 'latin1')).toString())
      .map(content => {
        assert.doesNotMatch(content, / cm$/m)
        const frame = content.match(/([\d.]+) ([\d.]+) ([\d.]+) -([\d.]+) re/)
        const [, left, top, width, height] = frame.map(v => Number(v) * 25.4 / 72)
        assert.ok(Math.abs(width - (w - 6) * 0.97) < 0.01)
        assert.ok(Math.abs(height - (h - 6) * 0.97) < 0.01)
        assert.ok(Math.abs(left * 2 + width - w) < 0.01)
        assert.ok(Math.abs(top * 2 - height - h) < 0.01)
        return content.replace(/^[\s\S]*?(?=[\d.]+ [\d.]+ [\d.]+ -[\d.]+ re)/, '')
      })
    assert.equal(streams[0], streams[1])
    assert.notEqual(streams[1], streams[2])
    assert.equal(streams[0], streams[3])
    for (const page of streams) {
      assert.match(page, /10 Tf/)
      assert.match(page, /9\.5 Tf/)
      assert.match(page, / Tj/)
      assert.match(page, / l\nS/)
      assert.ok(page.split(' re').length > 50)
      assert.match(page, /\nf\b/)
    }
    assert.match(data, /\/FontFile2/)
    if (w < h) assert.doesNotMatch(data, /\/PrintScaling \/None/)
    else assert.match(data, /\/PrintScaling \/None/)
    assert.match(data, /\/PickTrayByPDFSize true/)
    assert.doesNotMatch(data, /supplierPrint|\/URI\b|\/Subtype \/Image/)
  })
}
test('空单、超长字段和缺字不输出残缺的 PDF', () => {
  assert.throws(() => generate([]), /No labels/)
  assert.throws(() => generate([{ 规格: '长'.repeat(2000) }]), /exceeds/)
  assert.throws(() => generate([{ 规格: '🧪' }]), /Missing glyph/)
})
