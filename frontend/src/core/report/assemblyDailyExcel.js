const detailWidths = [16, 25, 18, 23, 15, 20, 33, 32, 20, 19, 19]
const summaryWidths = {
  date: [19, 25, 21, 33, 32, 19, 18, 25],
  line: [25, 21, 33, 32, 19, 29, 18, 25],
  product: [21, 33, 32, 25, 19, 29, 18, 25],
}
const headerRows = 6
const numberFormat = '#,##0.######'
const border = { bottom: { style: 'thin', color: { rgb: 'D6E1EC' } } }
const colors = { title: ['17456B', 'FFFFFF'], header: ['215780', 'FFFFFF'], line: ['E7F3F0', '165950'],
  code: ['E7F3F0', '165950'], day: ['DCEAF6', '193D65'], range: ['17456B', 'FFFFFF'], label: ['EEF3F8', '294866'] }

function style(kind, numeric, integer, whole) {
  const [background, foreground] = colors[kind] || ['FFFFFF', '203549']
  return {
    font: { name: 'Microsoft YaHei', sz: kind === 'title' ? 16 : 10, bold: !!colors[kind], color: { rgb: foreground } },
    fill: { patternType: 'solid', fgColor: { rgb: background } }, border,
    alignment: { horizontal: numeric ? 'right' : ['title', 'header'].includes(kind) ? 'center' : 'left',
      vertical: 'center', wrapText: true },
    ...(numeric && { numFmt: integer ? '0' : whole ? '#,##0' : numberFormat }),
  }
}

function makeSheet(XLSX, view, timestamp, tt) {
  const widths = view.byProduct ? summaryWidths[view.order] : detailWidths
  const last = view.fields.length - 1
  const sheet = { '!cols': widths.map(wch => ({ wch })), '!rows': [], '!merges': [] }
  let r = 0
  function write(value, c, last = c, kind = '', integer = false) {
    if (typeof value === 'string' && value.length > 32767) throw new Error('Excel cell limit exceeded')
    const numeric = typeof value === 'number'
    sheet[XLSX.utils.encode_cell({ r, c })] = {
      t: numeric ? 'n' : 's', v: value, s: style(kind, numeric, integer, Number.isInteger(value)),
    }
    if (last > c) sheet['!merges'].push({ s: { r, c }, e: { r, c: last } })
    const width = widths.slice(c, last + 1).reduce((a, b) => a + b, 0) - 2
    const lines = String(value).split('\n').reduce((n, text) =>
      n + Math.max(1, Math.ceil(text.replace(/[^\x00-\x7f]/g, 'xx').length / width)), 0)
    const hpt = Math.max(sheet['!rows'][r]?.hpt || 0, kind === 'title' ? 36 : Math.min(409, lines * 16 + 9))
    sheet['!rows'][r] = { hpt }
  }
  write(view.title, 0, last, 'title')
  r++
  write(tt('统计日期'), 0, 0, 'label')
  const factoryCol = view.byProduct ? 3 : 4
  const timeCol = view.byProduct ? 6 : 8
  write(view.dateText, 1, factoryCol - 1)
  write(tt('当前工厂'), factoryCol, factoryCol, 'label')
  write(view.factory, factoryCol + 1, timeCol - 1)
  write(tt('导出时间'), timeCol, timeCol, 'label')
  write(timestamp, timeCol + 1, last)
  r++
  write(tt('生产线'), 0, 0, 'label')
  const countCol = view.byProduct ? 4 : 6
  write(view.lineText, 1, countCol - 1)
  write(tt('记录数'), countCol, last - 3, 'label')
  write(view.count, last - 2, last - 2, '', true)
  write(tt('报工数量'), last - 1, last - 1, 'label')
  write(view.total, last)
  r++
  write(tt('查询条件'), 0, 0, 'label')
  write(view.conditionText, 1, last)
  r++
  write(tt('统计口径'), 0, 0, 'label')
  const layout = view.byProduct || view.order !== 'date' ? view.layoutText : ''
  const count = view.byProduct ? tt('汇总行数') + ' ' + view.summaryCount : ''
  write([layout, view.scopeText, count, view.note].filter(Boolean).join('  |  '), 1, last)
  r++
  view.fields.forEach((field, c) => write(field, c, c, 'header'))
  for (const entry of view.entries) {
    r++
    if (entry.values) {
      entry.values.forEach((value, c) => write(value, c, c, '', c === (view.byProduct ? last - 1 : 4)))
    } else {
      write(entry.label, 0, last - 3, entry.kind)
      write(tt('记录数'), last - 2, last - 2, entry.kind)
      write(entry.count, last - 1, last - 1, entry.kind, true)
      write(entry.total, last, last, entry.kind)
    }
  }
  if (r >= 1048576) throw new Error('Excel row limit exceeded')
  sheet['!ref'] = XLSX.utils.encode_range({ r: 0, c: 0 }, { r, c: last })
  return sheet
}

export async function dailyExcel(view, timestamp, tt) {
  const [mod, zipModule] = await Promise.all([import('xlsx-js-style'), import('jszip')])
  const XLSX = mod.default || mod
  const book = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book, makeSheet(XLSX, view, timestamp, tt), view.title)
  if (view.detailLayout) {
    const detail = { ...view, ...view.detailLayout, title: tt('报工明细') }
    XLSX.utils.book_append_sheet(book, makeSheet(XLSX, detail, timestamp, tt), detail.title)
  }
  const zip = await zipModule.default.loadAsync(XLSX.write(book, { bookType: 'xlsx', type: 'array' }))
  // xlsx-js-style 不序列化冻结窗格，汇总和明细两张表都需补工作表视图。
  const views = '<sheetViews><sheetView workbookViewId="0"><pane ySplit="' + headerRows +
    '" topLeftCell="A' + (headerRows + 1) + '" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
  for (let i = 1; i <= book.SheetNames.length; i++) {
    const path = 'xl/worksheets/sheet' + i + '.xml'
    const xml = await zip.file(path).async('string')
    const frozen = xml.replace(/<sheetViews>[^]*?<\/sheetViews>/, views)
    if (!frozen.includes(views)) throw new Error('Missing Excel sheet view')
    zip.file(path, frozen)
  }
  return {
    filename: [view.title, view.byProduct || view.order !== 'date' ? view.layoutText : '', view.from, view.to]
      .filter(Boolean).join('_') + '.xlsx',
    bytes: await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' }),
  }
}
