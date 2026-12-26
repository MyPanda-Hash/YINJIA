import assert from 'node:assert/strict'
import test from 'node:test'
import JSZip from 'jszip'
import XLSX from 'xlsx-js-style'
import { buildPaperWorkbook } from './paperExcelWorkbook.js'
import { paperImageBytes } from './paperExcelImages.js'

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='
const cell = { x: 0, y: 0, w: 120, h: 40, text: '累计流量' }
const image = { x: 120, y: 40, w: 320, h: 160, png }

test('按页插入曲线图片，保留可编辑单元格和无图页', async () => {
  const pages = [
    { name: '数据', cells: [cell] },
    { name: '曲线', cells: [cell], images: [image, { ...image, y: 200 }] },
    { name: '图纸', cells: [], images: [{ ...image, x: 0, y: 0 }] },
  ]
  const bytes = await paperImageBytes(buildPaperWorkbook(pages), pages)
  const zip = await JSZip.loadAsync(bytes)
  const xml = path => zip.file(path).async('string')
  assert.doesNotMatch(await xml('xl/worksheets/sheet1.xml'), /<drawing /)
  assert.match(await xml('xl/worksheets/sheet1.xml'), /fitToWidth="1" fitToHeight="0"/)
  assert.match(await xml('xl/worksheets/sheet1.xml'), /fitToPage="1"/)
  assert.match(await xml('xl/worksheets/sheet2.xml'), /<drawing r:id="paperImages"/)
  assert.match(await xml('xl/worksheets/_rels/sheet2.xml.rels'), /Target="..\/drawings\/drawing2.xml"/)
  const drawings = await xml('xl/drawings/drawing2.xml')
  assert.match(drawings, /<xdr:col>1<\/xdr:col>.*<xdr:row>1<\/xdr:row>/)
  assert.match(drawings, /<xdr:ext cx="3048000" cy="1524000"/)
  assert.match(drawings, /r:embed="rId2"/)
  assert.match(await xml('xl/drawings/_rels/drawing2.xml.rels'), /Target="..\/media\/paper2-2.png"/)
  assert.equal(await zip.file('xl/media/paper3-1.png').async('base64'), png)
  assert.match(await xml('[Content_Types].xml'), /\/xl\/drawings\/drawing3.xml/)
  const restored = XLSX.read(bytes, { type: 'array' })
  assert.equal(restored.Sheets['曲线'].A1.v, cell.text)
})
