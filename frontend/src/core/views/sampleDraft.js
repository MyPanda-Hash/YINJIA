// 外部两种样品纸面共用 DocSheet。空白行会自动带申请人，但申请人不是样品内容。
export function stripBlankSampleRows(panel, detail) {
  if (!['RD_SAMPLE_EXT', 'RD_SAMPLE_ND'].includes(panel) || !Array.isArray(detail?.items)) return detail
  const items = detail.items.filter(row => row && (row.id != null ||
    Object.entries(row).some(([k, v]) => !['申请人', '单据编号'].includes(k) && String(v ?? '').trim())))
  return { ...detail, items }
}

// 深链和「查询单据」可能仍按旧号过滤。只在改号时跟随服务端的最终编号。
export function followSavedNumber(oldNo, result, condition) {
  const saved = String(result?.['编号'] ?? '').trim()
  if (!saved || !oldNo || saved === String(oldNo)) return null
  if (condition._docNo) condition._docNo = saved
  return saved
}

// 仅翻译固定提示，其他错误可能带有业务数据。
const fixedErrors = new Set([
  '关联的数据记录不存在、已作废或无查看权限，请重新选择',
  '加标水明细已变化，请刷新后重试', '加标水关联字段未就绪，请联系管理员检查明细字段',
  '结论字段未配置，未保存，请联系管理员检查表头字段',
  '请先维护用户真实姓名，再生成样品单号',
  '请刷新页面后再填写单据', '编号分配繁忙，请重试', '单据编辑参数无效', '单据编辑需要业务事务',
  '请选择原物料和替代物料', '替代物料不能与原物料相同', '半成品不能作为替代料发放',
  '请选择有效且编码唯一的商品', '替代料须与原料计量单位一致，编码不超过60字，名称不超过100字',
  '请输入编号', '单据编号过长', '只有草稿可以修改单据编号', '来源已变化，请刷新后重试',
  '已有审批记录的单据编号不能更改或复用', '单据编号已被占用，请换一个编号',
])
export const draftError = (message, tt) => {
  if (String(message).startsWith('请检查产品编码')) return tt('请检查产品编码') + message.slice('请检查产品编码'.length)
  return fixedErrors.has(message) ? tt(message) : message
}
