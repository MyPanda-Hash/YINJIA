// 候选由后端按产品和有效规则筛选。前端仅在同一实物有多行可用时让操作员指明需求。
// 即使缓存里找不到候选也要发起扫码校验，让服务端说明禁用、换料或规则变更的具体原因。
export function substitutionScan(rows, code, raw, selected) {
  const exact = rows.find(r => r.编码 === code)
  if (exact) return { original: exact.编码 }
  const targets = rows.filter(r => !r.半成品 && r.本批应投 !== 0
    && (!r.实投物料编号 || r.实投物料编号 === code)
    && (!r.实际物料编号 || r.实际物料编号 === code)
    && r.可替代料?.some(item => item.物料编号 === code))
  if (targets.length > 1 && !targets.some(r => r.编码 === selected)) {
    return { pending: { code, raw, targets } }
  }
  return { original: selected || targets[0]?.编码 || undefined }
}

// 纸面保持 17 列。实物及其批次仍可按原键追溯，原配方编号只在替代时附到物料名称后。
export function mixSheetLine(row, label = key => key) {
  const original = String(row?.原物料编号 || '').trim()
  if (!original || original === row.物料编号) return row
  const name = row.物料名 || row.物料名称 || row.物料编号
  return { ...row, 物料名: `${name} (${label('原物料编号')} ${original})` }
}

// 只翻译固定提示，避免把工单、产品和实物编号提交给翻译服务。
const substitutionErrors = [
  '工单产品不明确，无法使用替代料', '半成品不能作为替代料发放', '请为替代料选择实发仓库',
  '清单内的原料不能替代其他行', '该物料可替代多项原料，请先选择对应的原料',
  '替代规则已变更，请核对原称量', '物料计量单位已变更，请核对原称量', '此物料本锅无需再投',
  '请核对原物料编号', '本轮已有暂存，换料请先清零', '本次请领和替代料的计量单位不一致',
  '替代领料规则已变化，请清零后重新扫码', '替代料批次分摊已变化，请重新扫码',
  '同一物料本锅只能有一个物料批次，请核对', '物料清单已变化，请核对已称物料',
]

export function substitutionError(message, tt) {
  if (typeof message !== 'string') return message
  const prefix = substitutionErrors.find(key => message === key || message.startsWith(key + ' '))
  if (prefix) return tt(prefix) + message.slice(prefix.length)
  const denied = message.match(/^当前产品 (.+) 不允许使用物料 (.+?)(?:，请核对清单和替代规则| 替代 (.+))$/)
  if (denied) {
    const key = denied[3] ? '当前产品 {1} 不允许使用物料 {2} 替代 {3}' : '当前产品 {1} 不允许使用物料 {2}，请核对清单和替代规则'
    return tt(key).replace(/\{(\d)\}/g, (_, i) => denied[i])
  }
  const weighed = message.match(/^本锅 (.+) 已称 (.+)，换料前请撤回该行全部称量$/)
  if (weighed) return tt('本锅 {1} 已称 {2}，换料前请撤回该行全部称量').replace(/\{(\d)\}/g, (_, i) => weighed[i])
  return message
}
