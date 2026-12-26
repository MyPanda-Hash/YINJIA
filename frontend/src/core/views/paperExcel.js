import { readPaperPage } from './paperExcelDom'
import { buildPaperWorkbook } from './paperExcelWorkbook'
import { capturePaperImages, writePaperFile } from './paperExcelImages'

// 仅复制当前纸面。控件的实时值可能尚未写入 HTML 属性或保存到数据库。
function copyPaper(root) {
  const clone = root.cloneNode(true)
  const selector = 'input,textarea,select'
  const originals = root.querySelectorAll(selector)
  clone.querySelectorAll(selector).forEach((field, i) => {
    const live = originals[i]
    if (live.type === 'file') return
    if (field.tagName === 'SELECT') {
      for (const [j, opt] of Array.from(field.options).entries()) opt.selected = live.options[j].selected
    } else {
      field.value = live.value
      if (field.type === 'checkbox' || field.type === 'radio') field.checked = live.checked
    }
  })
  clone.querySelectorAll('.rs-file-links').forEach(n => n.classList.remove('no-print'))
  clone.querySelectorAll([
    '.rsp-pages', '.rs-td-op', '.rs-op-pad', '.rsp-lib-pick', '.rs-lib-btn',
    '.no-print', '.ps-addbar', '.ps-addrow', '.ps-dev-add', '.el-popper',
  ].join(',')).forEach(n => n.remove())
  Object.assign(clone.style, {
    width: root.offsetWidth + 'px', maxWidth: 'none', zoom: '1', transform: 'none',
    height: 'auto', maxHeight: 'none', overflow: 'visible',
  })
  clone.querySelectorAll('.ps-scroll,.pds-scroll,.rsp-dt-table').forEach(n => {
    Object.assign(n.style, { overflow: 'visible', maxHeight: 'none', height: 'auto' })
  })
  return clone
}

async function capturePage(root, name) {
  if (!root.isConnected || !root.offsetWidth) throw new Error('Missing visible paper')
  const holder = document.createElement('div')
  holder.inert = true
  holder.style.cssText = 'position:fixed;left:-100000px;top:0;pointer-events:none;background:white'
  holder.style.width = root.offsetWidth + 'px'
  const clone = copyPaper(root)
  holder.appendChild(clone)
  document.body.appendChild(holder)
  try {
    const page = readPaperPage(clone, name)
    page.images = await capturePaperImages(clone, root)
    if (!page.cells.length && !page.images.length) throw new Error('Empty paper: ' + name)
    return page
  } finally {
    holder.remove()
  }
}

// 与 PDF 共用遍历、切换和还原逻辑。Excel 按原始纸宽量格，不按 PDF 的 A4 宽度重排。
export async function exportPaperExcel(collect, current) {
  const result = await collect(async (root, name) => {
    if (!current()) throw new Error('Document changed during export')
    return capturePage(root, name)
  })
  if (!result || !current()) throw new Error('Document no longer available')
  const { shots: pages, name } = result
  await writePaperFile(buildPaperWorkbook(pages), pages, name)
}
