// 读取已挂载、去掉缩放的纸面副本。用实际边界映射单元格，兼容跨行跨列、
// 分节独立列宽、用户改名/增减字段，以及按内容变化的自然行高。
const boxes = [
  'td', 'th', '.rs-ilabel', '.rs-ivalue',
  '.rsp-cover-company', '.rsp-cover-docno', '.rsp-cover-title',
  '.as-company', '.as-docno', '.as-title', '.as-info-label', '.as-info-value',
  '.as-no', '.as-name', '.as-row:not(.as-row-phases) > .as-fill:not(.as-fill-split,.as-fill-multi)',
  '.as-fill-split > .as-fill-main', '.as-second-label', '.as-second-value', '.as-sub',
  '.as-phase-head', '.as-phase-row-label', '.as-phase-row-value',
  '.as-sign-cell', '.as-sign-val', '.as-remark-label', '.as-remark-attach',
  '.as-remark-input', '.as-remark-ro', '.as-attach-top',
  '.ps-company', '.ps-docno', '.ps-title', '.ps-info-label', '.ps-info-value', '.ps-principle',
  '.pds-company', '.pds-title', '.pds-filter-txt', '.pds-flow-empty',
  '.pds-flow-main > span:not(.pds-flow-caret)', '.pds-flow-step',
].join(',')

const excluded = [
  '.no-print', '.rs-td-op', '.rs-th-op', '.rsp-op-pad', '.rs-op-pad', '.c-op', '.c-dev',
  '.rs-tool', '.rs-lib-btn', '.rs-lib-pick', '.rsp-lib-pick', '.rs-dev-badge',
  '.as-phase-toggle', '.as-phase-footer', '.el-icon', '.el-input__suffix', '.el-input__prefix',
  '.el-input__count', '.el-select__input-wrapper', '.el-select__placeholder.is-transparent',
  '.el-popper', '.fac-empty', '.fac-del', '.fac-actions', '.el-overlay', '.el-dialog',
  'button', 'svg', 'script', 'style', 'input[type=file]', 'input[type=hidden]',
].join(',')

function cellText(el) {
  // 已审变更申请的勾选文件是链接按钮，仍要把文件名写进纸面。
  if (el.matches('.rs-file-links')) return [...el.querySelectorAll('button')].map(b => b.textContent.trim()).join('、')
  if (el.matches(excluded)) return ''
  if (el.matches('.el-checkbox,.el-radio')) {
    const checked = el.querySelector('input')?.checked ?? el.classList.contains('is-checked')
    return (checked ? '☑ ' : '□ ') + el.textContent.trim()
  }
  if (el.matches('input,textarea')) {
    if (el.type === 'checkbox' || el.type === 'radio') return el.checked ? '☑' : '□'
    return el.value
  }
  if (el.matches('select')) return [...el.selectedOptions].map(o => o.textContent).join('、')
  if (el.matches('br')) return '\n'
  if (el.matches('img')) return el.alt || ''
  if (el.matches('.rs-combo,.rs-range-in') && el.querySelector('input')) {
    const values = [...el.querySelectorAll('input')].map(input => input.value)
    if (!values.some(Boolean)) return ''
    return values.join(el.matches('.rs-combo') ? ' / ' : '-')
  }
  if (el.matches('.rs-ref-text,.as-ref-text,.rsp-cover-docno-val') &&
      (el.matches('.is-empty,.rs-docno-empty') || el.textContent === el.parentElement.title)) return ''
  // Element Plus 下拉框的 input 是搜索框，选中值显示在标签/placeholder 中。
  if (el.matches('.el-select')) {
    return [...el.querySelectorAll('.el-select__tags-text,.el-select__placeholder:not(.is-transparent)')]
      .map(item => item.textContent.trim()).filter(Boolean).join('、')
  }
  const parts = []
  for (const node of el.childNodes) {
    if (node.nodeType === 3) {
      if (node.data.trim()) parts.push(node.data)
    } else if (node.nodeType === 1 && getComputedStyle(node).display !== 'none') {
      const part = cellText(node)
      if (part) parts.push(part)
    }
  }
  const separator = el.matches('.as-sub,.rsp-footer-field') ? '\n'
    : el.matches('.rs-checks,.fac-list,.as-phase-head,.pds-flow-step') ? '  ' : ''
  return parts.join(separator)
}

// 部分记录表把公司名/标题与右侧编号放在同一个 td，编号字号和对齐方式不同。
function splitHeading(el, rect, box) {
  const number = el.querySelector('.rs-onecell > .rs-docno-line,.rsp-title-docno')
  if (!number) return null
  const numberText = cellText(number).trim()
  const cut = number.getBoundingClientRect().left - rect.left
  if (!numberText || cut < 4 || cut > box.w - 4) return null
  const company = el.querySelector('.rs-company-inline')
  const title = company ? cellText(company) : [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.data).join('')
  return [
    { ...box, w: cut, ...styleOf(company || el), text: title.trim(), align: company ? 'left' : 'center' },
    { ...box, x: box.x + cut, w: box.w - cut, ...styleOf(number), text: numberText, align: 'right' },
  ]
}

function backgroundOf(el) {
  for (let node = el; node; node = node.parentElement) {
    const color = getComputedStyle(node).backgroundColor
    if (color !== 'rgba(0, 0, 0, 0)' && color !== 'transparent') return color
    if (node.matches('table,.approval-sheet,.progress-sheet,.prod-doc-sheet')) break
  }
  return ''
}

function styleOf(el) {
  const style = getComputedStyle(el)
  const inner = el.querySelector('.rs-topic,.rs-topic-input input,.pds-badge,.ps-status-tag,.ps-level-block,.rsp-cover-val,.rs-txt,.as-ro-text')
  const font = inner ? getComputedStyle(inner) : style
  const flex = style.display === 'flex' && style.flexDirection === 'row'
  const align = el.matches('.rs-topic-cell') ? 'center' : flex ? style.justifyContent : style.textAlign
  return {
    bold: Number(font.fontWeight) >= 600,
    fontSize: parseFloat(font.fontSize),
    color: font.color,
    background: backgroundOf(el),
    border: !el.matches('.rsp-cover-company,.rsp-cover-title,.rsp-cover-docno,.rsp-cover-lb,.rsp-cover-vl,.pds-company,.pds-title,.pds-filter-txt'),
    align: align.includes('center') ? 'center' : /right|end/.test(align) ? 'right' : 'left',
    vertical: style.verticalAlign === 'top' || el.matches('.as-sub,.as-remark-input,.as-remark-ro') ? 'top'
      : style.verticalAlign === 'bottom' ? 'bottom' : 'center',
  }
}

export function readPaperPage(root, name) {
  const origin = root.getBoundingClientRect()
  const cells = []
  let width = Math.max(root.scrollWidth, origin.width)
  let height = Math.max(root.scrollHeight, origin.height)
  for (const el of root.querySelectorAll(boxes)) {
    // 水质子表、封面和滤效表头都有嵌套格，只输出最内层，避免整块重复合并。
    if (el.matches('td,th') && el.querySelector('table,.rsp-cover-page,.rs-irow')) continue
    if (el.closest(excluded) || getComputedStyle(el).visibility === 'hidden') continue
    const rect = el.getBoundingClientRect()
    const { left, top, width: w, height: h } = rect
    if (w < 1 || h < 1) continue
    const x = Math.max(0, left - origin.left)
    const y = Math.max(0, top - origin.top)
    width = Math.max(width, x + w)
    height = Math.max(height, y + h)
    const box = { x, y, w, h }
    const heading = el.matches('.rs-docno,.rsp-plain-title') && splitHeading(el, rect, box)
    if (heading) cells.push(...heading)
    else cells.push({ ...box, text: cellText(el).trim(), ...styleOf(el) })
  }
  return { name, width, height, cells }
}
