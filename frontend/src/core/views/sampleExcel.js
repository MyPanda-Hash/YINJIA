import XLSX from 'xlsx-js-style'

const line = { style: 'thin', color: { rgb: '333333' } }
const border = { top: line, bottom: line, left: line, right: line }

// Excel 合并格不会自动增高，按可用宽度估算中英文混排和显式换行。
function height(value, width, size) {
  const lines = String(value).split(/\r?\n/).reduce((sum, part) => {
    const units = Array.from(part).reduce((n, ch) => n + (ch.charCodeAt(0) < 128 ? 0.6 : 1), 0)
    return sum + Math.max(1, Math.ceil(units * size * 1.45 / (width - 14)))
  }, 0)
  return Math.min(409, lines * size * 1.55 + 10)
}

export function sampleWorkbook(cfg, head, tt) {
  const cols = cfg.grid.cols
  const data = [], merges = [], heights = []
  function row(cells, minHeight, size = 11, bold = false, horizontal = 'left', vertical = 'center') {
    const r = data.length
    const values = []
    let hpt = minHeight
    for (const { value, span = 1 } of cells) {
      const c = values.length
      const width = cols.slice(c, c + span).reduce((w, col) => w + col.w, 0)
      hpt = Math.max(hpt, height(value, width, size))
      if (span > 1) merges.push({ s: { r, c }, e: { r, c: c + span - 1 } })
      // 合并区边缘也要写样式，否则 Excel 会丢掉部分边框。
      for (let i = 0; i < span; i++) {
        const v = i ? '' : value
        values.push({
          v, t: typeof v === 'number' ? 'n' : 's',
          s: { border, font: { name: 'SimSun', sz: size, bold },
            alignment: { horizontal, vertical, wrapText: true } },
        })
      }
    }
    data.push(values)
    heights.push({ hpt })
  }

  const full = cols.length
  const label = (f, sep = '') => ({
    span: f.span, value: tt(f.label) + '：' + sep + (head[f.key] ?? ''),
  })
  row([{ value: tt(cfg.titlePart1) + '（' + tt(cfg.titlePart2) + '）', span: full }], 55, 20, true, 'center')
  row(cfg.info.map(f => label(f, '\n')), 44)
  if (cfg.attach) row([{ ...label(cfg.attach), span: full }], 30)
  row(cols.map(c => ({ value: tt(c.label) })), 34, 12, true, 'center')
  const items = head.detail?.items || []
  for (const item of items.length ? items : [{}]) {
    row(cols.map(c => ({ value: item[c.key] ?? '' })), cfg.grid.rowH * 0.75, 11, false, 'left', 'top')
  }
  const signs = cfg.legacySignCells && String(head.确认 ?? '').trim() ? cfg.legacySignCells : cfg.signCells
  row(signs.map(f => label(f)), 40)

  const ws = XLSX.utils.aoa_to_sheet(data)
  ws['!merges'] = merges
  ws['!cols'] = cols.map(c => ({ wpx: c.w }))
  ws['!rows'] = heights
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, tt(cfg.titlePart2).slice(0, 31).replace(/[\\/:?*\[\]]/g, '-'))
  return wb
}

export function downloadSample(cfg, head, name, tt) {
  const file = [name || tt(cfg.titlePart2), head.单据编号].filter(Boolean).join('-')
  XLSX.writeFile(sampleWorkbook(cfg, head, tt), file.replace(/[\\/:*?"<>|]/g, '-') + '.xlsx')
}
