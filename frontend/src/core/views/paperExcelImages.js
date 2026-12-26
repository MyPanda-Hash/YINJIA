import XLSX from 'xlsx-js-style'

const relNS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const drawingNS = 'http://schemas.openxmlformats.org/drawingml/2006'
const emu = px => Math.round(px * 9525)

// 独立 SVG 不继承 Vue 组件中的样式，把曲线、网格和标题的计算样式复制到副本。
async function chartImage(svg, w, h) {
  const copy = svg.cloneNode(true)
  copy.setAttribute('width', w)
  copy.setAttribute('height', h)
  const parts = copy.querySelectorAll('*')
  svg.querySelectorAll('*').forEach((node, i) => {
    const style = getComputedStyle(node)
    for (const key of ['fill', 'stroke', 'stroke-width', 'font-size', 'font-family', 'font-weight', 'text-anchor']) {
      parts[i].style.setProperty(key, style.getPropertyValue(key))
    }
  })
  const image = new Image()
  image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(copy))
  await image.decode()
  return image
}

export async function capturePaperImages(root, live = root) {
  const origin = root.getBoundingClientRect()
  const canvases = [...live.querySelectorAll('canvas')]
  const images = []
  let index = 0
  for (const node of root.querySelectorAll('img, canvas, svg.rsp-chart-svg')) {
    // cloneNode 不复制 canvas 的位图，取当前页原件的像素和副本的排版坐标。
    let source = node.matches('canvas') ? canvases[index++] : node
    if (!source || node.closest('.no-print, button, .el-icon, [role="button"]')) continue
    const { left, top, width: w, height: h } = node.getBoundingClientRect()
    if (w < 12 || h < 12 || getComputedStyle(node).visibility === 'hidden') continue
    try {
      if (node.matches('svg')) source = await chartImage(node, w, h)
      if (node.matches('img')) {
        if (!node.getAttribute('src')) continue
        await node.decode()
      }
      if (node.matches('canvas') && (!source.width || !source.height)) continue
      const canvas = document.createElement('canvas')
      const scale = Math.min(2, 4096 / Math.max(w, h))
      canvas.width = Math.round(w * scale)
      canvas.height = Math.round(h * scale)
      canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height)
      const png = canvas.toDataURL('image/png').split(',')[1]
      if (png) images.push({ x: left - origin.left, y: top - origin.top, w, h, png })
    } catch (error) {
      // 跨域图片可能不允许读取像素，不重发请求，保留其余纸面数据。
      console.warn('paper-excel-image', node.tagName, error)
    }
  }
  return images
}

function marker(kind, value, edges) {
  let n = 0
  while (n + 1 < edges.length && value >= edges[n + 1] - 0.5) n++
  const offset = emu(Math.max(0, value - edges[n]))
  return `<xdr:${kind}>${n}</xdr:${kind}><xdr:${kind}Off>${offset}</xdr:${kind}Off>`
}

function picture(image, grid, id) {
  const from = marker('col', image.x, grid.x) + marker('row', image.y, grid.y)
  // 跟随行列移动，保持长宽比，不随同一行的长正文拉伸曲线图。
  return `<xdr:oneCellAnchor><xdr:from>${from}</xdr:from>
    <xdr:ext cx="${emu(image.w)}" cy="${emu(image.h)}"/>
    <xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${id}" name="Image ${id}"/><xdr:cNvPicPr/></xdr:nvPicPr>
    <xdr:blipFill><a:blip r:embed="rId${id}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>
    <xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic>
    <xdr:clientData/></xdr:oneCellAnchor>`
}

function relationship(id, kind, target) {
  return `<Relationship Id="${id}" Type="${relNS}/${kind}" Target="${target}"/>`
}

const emptyRels = '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>'

// xlsx-js-style 负责表格。只为带图片的页增加绘图部件，保留原有样式与关系。
export async function paperImageBytes(book, pages) {
  const { default: JSZip } = await import('jszip')
  const zip = await JSZip.loadAsync(XLSX.write(book, { bookType: 'xlsx', type: 'array' }))
  let types = await zip.file('[Content_Types].xml').async('string')
  for (const [i, page] of pages.entries()) {
    // 文件按单页宽度打印，长记录允许纵向续页，避免右侧列被分印到下一张。
    const n = i + 1
    const sheetPath = `xl/worksheets/sheet${n}.xml`
    const original = await zip.file(sheetPath).async('string')
    const xml = original
      .replace('<dimension ', '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ')
      .replace('<sheetView ', '<sheetView showGridLines="0" ')
      .replace(/<pageMargins [^>]*\/>/, '$&<pageSetup paperSize="9" fitToWidth="1" fitToHeight="0"/>')
    zip.file(sheetPath, xml)
    if (!page.images?.length) continue
    const grid = book.Sheets[book.SheetNames[i]]['!paperGrid'] || { x: [0], y: [0] }
    const drawing = `drawing${n}.xml`
    const links = [], anchors = []
    page.images.forEach((image, j) => {
      const name = `paper${n}-${j + 1}.png`
      zip.file('xl/media/' + name, image.png, { base64: true })
      links.push(relationship('rId' + (j + 1), 'image', '../media/' + name))
      anchors.push(picture(image, grid, j + 1))
    })
    zip.file('xl/drawings/' + drawing, `<xdr:wsDr xmlns:xdr="${drawingNS}/spreadsheetDrawing" xmlns:a="${drawingNS}/main" xmlns:r="${relNS}">${anchors.join('')}</xdr:wsDr>`)
    zip.file('xl/drawings/_rels/' + drawing + '.rels', emptyRels.replace('</Relationships>', links.join('') + '</Relationships>'))
    types = types.replace('</Types>', `<Override PartName="/xl/drawings/${drawing}" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>`)
    const relPath = `xl/worksheets/_rels/sheet${n}.xml.rels`
    const rels = await zip.file(relPath)?.async('string') || emptyRels
    zip.file(relPath, rels.replace('</Relationships>', relationship('paperImages', 'drawing', '../drawings/' + drawing) + '</Relationships>'))
    zip.file(sheetPath, xml.replace('</worksheet>', '<drawing r:id="paperImages"/></worksheet>'))
  }
  zip.file('[Content_Types].xml', types)
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
}

export async function writePaperFile(book, pages, filename) {
  const name = String(filename || 'Sheet').replace(/\.xlsx$/i, '').replace(/[\\/:*?"<>|]/g, '-') + '.xlsx'
  const bytes = await paperImageBytes(book, pages)
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  try { link.click() } finally { setTimeout(() => URL.revokeObjectURL(url), 30000) }
}
