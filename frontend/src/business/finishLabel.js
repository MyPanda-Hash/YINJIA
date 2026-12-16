import { parseWorkOrderCode } from './scanCode.js'

export function finishQuery(input, receipt = '') {
  if (receipt) return { receipt }
  const q = String(input || '').trim()
  if (q.includes('@FG2:')) return { q }
  if (q.includes('@') || q.includes('|')) {
    const scan = parseWorkOrderCode(q)
    if (scan.ok) return { q: scan.wo, line: scan.line }
  }
  return { q }
}

export function packPlan(total, perBox, available) {
  const positive = (x) => /^[1-9][0-9]{0,8}$/.test(String(x))
  if (!positive(total) || !positive(perBox)) return { error: '数量必须是正整数' }
  if (!Number.isFinite(Number(available)) || Number(total) > Number(available)) return { error: '本次打码数量不能超过可打数量' }
  const tail = total % perBox
  const full = Math.floor(total / perBox)
  const count = full + Number(tail > 0)
  if (count > 100) return { error: '每次最多打印100箱，请分次打码' }
  return { full, tail, count }
}

export function finishRequestId() {
  // 车间局域网 HTTP 下没有 randomUUID，仍可使用 getRandomValues。
  const data = crypto.getRandomValues(new Uint8Array(16))
  data[6] = (data[6] & 15) | 64
  data[8] = (data[8] & 63) | 128
  const id = Array.from(data, x => x.toString(16).padStart(2, '0')).join('')
  return [id.slice(0, 8), id.slice(8, 12), id.slice(12, 16), id.slice(16, 20), id.slice(20)].join('-')
}

export function finishGroups(boxes) {
  const result = new Map()
  for (const box of boxes || []) {
    if (!result.has(box.单据编号)) result.set(box.单据编号, { ...box, boxes: [] })
    result.get(box.单据编号).boxes.push(box)
  }
  return [...result.values()]
}

export function cardHtml(labels) {
  if (!Array.isArray(labels) || !labels.length) throw new Error('标示卡生成失败')
  const w = labels[0].纸宽
  const h = labels[0].纸高
  if (!((w === 70 && h === 50) || (w === 75 && h === 100) || (w === 100 && h === 75))) throw new Error('请选择标签纸尺寸')
  const imgs = labels.map(l => {
    if (l.纸宽 !== w || l.纸高 !== h || !/^data:image\/png;base64,[a-zA-Z0-9+/]+=*$/.test(l.成品卡图)) {
      throw new Error('标示卡生成失败')
    }
    return '<img class="fg-label-print" alt="" src="' + l.成品卡图 + '">'
  })
  // 纸张与位图方向一致。给浏览器分页取整留 0.3mm，末页不再强制换页。
  return '<style>@page{size:' + w + 'mm ' + h + 'mm;margin:0}' +
    '#yj-print-host .fg-label-print{display:block;width:' + (w - 0.3) + 'mm;height:' + (h - 0.3) +
    'mm;max-width:none;margin:0;padding:0;break-inside:avoid;page-break-inside:avoid}' +
    '#yj-print-host .fg-label-print + .fg-label-print{break-before:page;page-break-before:always}</style>' + imgs.join('')
}
