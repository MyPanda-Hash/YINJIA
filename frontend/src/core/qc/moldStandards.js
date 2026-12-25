export const stopOptions = ['严重粘模（脱皮）', '严重脱粉']
const CHECK_OPTIONS = {
  appearance: ['无粘模（均匀）', '轻微粘模（粗糙）', '严重粘模（脱皮）'],
  depowder: ['无明显脱粉', '轻微脱粉', '严重脱粉'],
}
export function checkOptions(c) {
  if (/脱粉/.test(c.label) || c.key === 'depowder') return CHECK_OPTIONS.depowder
  return CHECK_OPTIONS.appearance
}

// 仅替换服务端生成的标准范围单位旁标题，不改业务记录或提交的原文。
export function rangeText(value, translate) {
  return String(value ?? '').replace(/(^|（)中间值 (?=[0-9])/, (_,prefix)=>prefix+translate('中间值')+' ')
}
export const patrolHeader = '两端密度（伊可普产品需要测试）'
export const patrolValues = ['长度实测1','内径实测1','重量实测1','两液密度','表面状态','跌落强度','抗压强度','结果判定']
export const standardKeys = ['编号1','型号1','长度标准1','内径标准1','重量标准1']
export const rodCode = value => String(value || '').trim().replace(/(?:-tb)+$/i,'').replace(/^(.+)$/, '$1-TB')

export function productionOptions(data) {
  return (data?.list || []).flatMap(row => !row.工艺清单单号 && row.可选工艺?.length
    ? row.可选工艺.map(opt => ({...row, ...opt})) : [row])
}

export function applyPatrolStandard(row, source) {
  for (const field of standardKeys) row[field] = source[field] ?? ''
  row.车间 = source.生产车间 || row.车间 || ''
}
export function needsMeasurementReview(row, source) {
  return (standardKeys.some(k => String(row[k] || '') !== String(source[k] || '')) ||
    (source.生产车间 && source.生产车间 !== row.车间)) &&
    patrolValues.some(k => String(row[k] ?? '').trim() !== '')
}

// 显式刷新时根据工艺重取规格。工单关联键和已填写的管理信息不随刷新改变。
export function mergeMoldHead(target, source = {}) {
  if (target.工艺清单单号 && target.工艺清单单号 !== source.工艺清单单号) return false
  for (const key of ['表单管理人','使用范围','密级','工艺清单单号']) {
    if (!String(target[key] ?? '').trim() && source[key]) target[key] = source[key]
  }
  if ('规格型号' in source) target.规格型号 = source.规格型号 || ''
  return true
}

export function localDay(now = new Date()) {
  return [now.getFullYear(), now.getMonth()+1, now.getDate()].map(n=>String(n).padStart(2,'0')).join('-')
}
export function patrolRow(row, seq, person, day, now = new Date()) {
  const time = now.toTimeString().slice(0,5)
  const block = {行号:seq, 巡线时间:day + ' ' + time, 巡线人员:person}
  applyPatrolStandard(block, row)
  return block
}

export const firstInfoFields = [
  { key: '表单管理人', label: '表单管理人' },
  { key: '密级', label: '密级', options: ['保密', '内部', '公开'] },
  { key: '使用范围', label: '使用范围', options: ['炭棒成型车间', '工艺科/成型车间', '工程技术中心', '银嘉内部', '公司内'] },
]
const C95_KEYS = ['客户代码', '客户名称', '产品编码', '产品名称', '规格型号']
export function needsC95Notice(head) {
  return C95_KEYS.some((k) => /(^|[^A-Za-z0-9])C-?95([^0-9]|$)/i.test(String(head?.[k] || '')))
}
