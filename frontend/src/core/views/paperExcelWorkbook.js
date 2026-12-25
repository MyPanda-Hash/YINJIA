import XLSX from 'xlsx-js-style'

// 同一条表格边界在嵌套表格和 flex 行之间可能相差几像素。按最左/上边界
// 分组，避免连续小偏差把两条本来不同的边界合并在一起。
function axis(cells, start, length) {
  const points = cells.flatMap(c => [c[start], c[start] + c[length]]).sort((a, b) => a - b)
  const cuts = []
  const index = new Map()
  for (const p of points) {
    if (!cuts.length || p - cuts.at(-1) > 3) cuts.push(p)
    index.set(p, cuts.length - 1)
  }
  if (cuts.length < 2) cuts.push((cuts[0] || 0) + 4)
  return {
    cuts,
    sizes: cuts.slice(1).map((p, i) => p - cuts[i]),
    span(cell) {
      const first = Math.min(index.get(cell[start]), cuts.length - 2)
      return [first, Math.max(first, index.get(cell[start] + cell[length]) - 1)]
    },
  }
}

function rgb(value) {
  const css = String(value || '').trim()
  if (/^#[a-f\d]{3}$/i.test(css)) return css.slice(1).replace(/./g, '$&$&').toUpperCase()
  if (/^#?[a-f\d]{6}$/i.test(css)) return css.replace('#', '').toUpperCase()
  if (!/^rgba?\(/i.test(css)) return null
  const parts = css.match(/[\d.]+/g)?.map(Number)
  if (!parts || parts.length < 3 || parts[3] === 0) return null
  return parts.slice(0, 3).map(n => Math.round(n).toString(16).padStart(2, '0')).join('').toUpperCase()
}

function cellStyle(cell) {
  const fill = rgb(cell.background)
  return {
    font: {
      name: 'SimSun', sz: Math.max(1, Math.round((cell.fontSize || 14) * 1.5) / 2),
      bold: !!cell.bold, color: { rgb: rgb(cell.color) || '222222' },
    },
    alignment: { horizontal: cell.align || 'left', vertical: cell.vertical || 'center', wrapText: true },
    ...(fill ? { fill: { patternType: 'solid', fgColor: { rgb: fill } } } : {}),
  }
}

// 纸面有时把签名、单位等小格悬在其他格上。Excel 的合并区不能交叉。
// 优先保留有内容的格，重叠处缩到可用矩形，完全覆盖时把文字并入同一格。
function layout(cells, cols, rows) {
  const occupied = rows.sizes.map(() => [])
  const placed = []
  const bySize = cells.slice().sort((a, b) =>
    Number(b.text !== '') - Number(a.text !== '') || a.w * a.h - b.w * b.h)
  for (const cell of bySize) {
    const [x, xEnd] = cols.span(cell)
    const [y, yEnd] = rows.span(cell)
    let best, area = 0
    for (let r = y; r <= yEnd; r++) {
      for (let c = x; c <= xEnd; c++) {
        if (occupied[r][c]) continue
        let last = c
        while (last < xEnd && !occupied[r][last + 1]) last++
        let bottom = r
        while (bottom < yEnd && !occupied[bottom + 1].slice(c, last + 1).some(Boolean)) bottom++
        const size = (last - c + 1) * (bottom - r + 1)
        if (size > area) {
          best = { cell, x: c, y: r, xEnd: last, yEnd: bottom }
          area = size
        }
        c = last
      }
      if (area === (xEnd - x + 1) * (yEnd - y + 1)) break
    }
    if (!best) {
      const owner = occupied[y][x].cell
      if (cell.text !== '' && cell.text !== owner.text) {
        owner.text = [owner.text, cell.text].filter(v => v !== '').join('\n')
      }
      continue
    }
    placed.push(best)
    for (let r = best.y; r <= best.yEnd; r++) {
      for (let c = best.x; c <= best.xEnd; c++) occupied[r][c] = best
    }
  }
  return placed
}

// Excel 不自动增高合并单元格。先满足单行，再补跨行格缺少的高度。
function adjustHeights(placed, widths, heights) {
  const sum = (arr, from, to) => arr.slice(from, to + 1).reduce((n, v) => n + v, 0)
  placed.sort((a, b) => (a.yEnd - a.y) - (b.yEnd - b.y))
  for (const { cell, x, y, xEnd, yEnd } of placed) {
    if (cell.text === '') continue
    const size = cell.fontSize || 14
    const width = Math.max(size, sum(widths, x, xEnd) - 6)
    let lines = 0
    for (const line of String(cell.text).split(/\r?\n/)) {
      let units = 0
      for (const ch of line) units += ch.charCodeAt(0) < 128 ? 0.57 : 1
      lines += Math.max(1, Math.ceil(units * size / width))
    }
    const extra = lines * size * 1.34 + 5 - sum(heights, y, yEnd)
    if (extra > 0) heights[yEnd] += extra
  }
}

// 超过 Excel 单行/单列限制时，拆成物理行列再合并，以便长正文能完整显示。
function partitions({ sizes, cuts }, limit) {
  const offsets = [0], parts = [], edges = [cuts[0]]
  for (const [idx, size] of sizes.entries()) {
    const count = Math.ceil(size / limit)
    for (let i = 1; i <= count; i++) {
      parts.push(size / count)
      edges.push(cuts[idx] + (cuts[idx + 1] - cuts[idx]) * i / count)
    }
    offsets.push(parts.length)
  }
  return { offsets, parts, edges }
}

const thin = { style: 'thin', color: { rgb: '333333' } }
function putRange(ws, cell, s, e) {
  if (s.r !== e.r || s.c !== e.c) ws['!merges'].push({ s, e })
  const base = cellStyle(cell)
  for (let r = s.r; r <= e.r; r++) {
    for (let c = s.c; c <= e.c; c++) {
      const first = r === s.r && c === s.c
      const v = first ? cell.text : ''
      const style = { ...base }
      if (cell.border) {
        const border = {}
        if (r === s.r) border.top = thin
        if (r === e.r) border.bottom = thin
        if (c === s.c) border.left = thin
        if (c === e.c) border.right = thin
        style.border = border
      }
      if (!first && !base.fill && !Object.keys(style.border || {}).length) continue
      const key = XLSX.utils.encode_cell({ r, c })
      ws[key] = { t: typeof v === 'number' ? 'n' : 's', v, s: style }
    }
  }
}

function paperSheet(page) {
  const hasArea = c => c.w > 0 && c.h > 0 && [c.x, c.y, c.w, c.h].every(Number.isFinite)
  const cells = page.cells.filter(hasArea)
    .map(c => ({ ...c, text: Number.isFinite(c.text) ? c.text : String(c.text ?? '') }))
  const bounds = cells.concat((page.images || []).filter(hasArea))
  if (!bounds.length) return XLSX.utils.aoa_to_sheet([['']])
  const cols = axis(bounds, 'x', 'w'), rows = axis(bounds, 'y', 'h')
  const placed = layout(cells, cols, rows)
  adjustHeights(placed, cols.sizes, rows.sizes)
  const h = partitions(rows, 540), w = partitions(cols, 1300)
  const ws = {
    '!ref': 'A1:' + XLSX.utils.encode_cell({ r: h.parts.length - 1, c: w.parts.length - 1 }),
    '!cols': w.parts.map(wpx => ({ wpx })),
    '!rows': h.parts.map(px => ({ hpt: Math.ceil(px * 0.75) })),
    '!merges': [],
    // 供图片锚点换算使用，保留浏览器原始像素坐标，不写入 xlsx。
    '!paperGrid': { x: w.edges, y: h.edges },
    '!margins': { left: 0.25, right: 0.25, top: 0.35, bottom: 0.35, header: 0.15, footer: 0.15 },
  }
  for (const { cell, x, y, xEnd, yEnd } of placed) {
    putRange(ws, cell, { r: h.offsets[y], c: w.offsets[x] },
      { r: h.offsets[yEnd + 1] - 1, c: w.offsets[xEnd + 1] - 1 })
  }
  return ws
}

function sheetName(value, used) {
  const name = String(value || '').replace(/[\\/:?*\[\]\x00-\x1f]/g, '-').trim().replace(/^'+|'+$/g, '') || 'Sheet'
  for (let n = 1; ; n++) {
    const suffix = n === 1 ? '' : ' (' + n + ')'
    const candidate = name.slice(0, 31 - suffix.length).replace(/[\ud800-\udbff']+$/, '') + suffix
    if (!used.has(candidate.toLowerCase())) {
      used.add(candidate.toLowerCase())
      return candidate
    }
  }
}

export function buildPaperWorkbook(pages) {
  const wb = XLSX.utils.book_new()
  const used = new Set()
  for (const page of pages) XLSX.utils.book_append_sheet(wb, paperSheet(page), sheetName(page.name, used))
  return wb
}
