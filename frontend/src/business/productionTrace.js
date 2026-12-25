import { parseWorkOrderCode, splitScan } from './scanCode.js'

// 保留称重标、框标和箱码原文。仅工单码解 1000 行号前缀，物料码必须同时匹配编码和批次。
export function traceLookup(raw) {
  const key = String(raw ?? '').trim()
  // 新成品标签首段也是工单，先提取末段唯一箱码，避免误走工单查询。
  const carton = key.match(/@(FG2:[0-9A-F]{32})$/)
  if (carton) return { key: carton[1] }
  const short = key.match(/^([^#@|]+)#([1-9]\d*)$/)
  if (short) return { key: short[1].trim(), line: Number(short[2]) }
  if (key.includes('@') || key.includes('|')) {
    const [code, batch] = splitScan(key)
    if (/^GD[-0-9]/i.test(code || '')) {
      const order = parseWorkOrderCode(key)
      return { key: order.wo, line: order.line }
    }
    if (code && batch) return { key, material: code, batch }
    if (code) return { key: code }
  }
  return { key }
}

const checks = {
  首件检验: 'QC_FIRST_INSP', 制程检验: 'QC_PROC_INSP', 出货检验表观: 'QC_ASM_INSP',
}

export const traceSections = [
  ['排产数据', '工单排产', '生产线 生产状态 排产数量 计划开工日 工序交期 操作员 批次号'],
  ['领料数据', '生产领料', '领料单号 领料日期 材料编码 材料名称 批号 数量 单位 原物料编号 原物料名称 替代规则ID 单据状态 范围', 'MATERIAL_OUT'],
  ['混料记录', '混料记录', '混料记录号 混料主单号 锅次 配料批次号 物料编号 物料名称 物料批次 实际用量 重量单位 原物料编号 原物料名称 替代规则ID 计划用量 配方版本 转速 物料水分 开始时间 结束时间 操作人 确认人', 'WO_MIXING_LIST'],
  ['半成品称重', '半成品称重', '混料单号 批次号 重量 称重时间 操作人 领料单号 打印次数 二维码内容', 'WO_MIXING_LIST'],
  ['半成品领料记录', '半成品领料记录', '单据编号 混料单号 半成品编码 批次号 重量 领用人 领料时间', 'SEMI_PICK_LIST'],
  ['灌料记录', '灌料记录', '混料单号 框标单号 炭棒批次 配料批次号 灌料日期 框数 操作人 二维码内容', 'WO_MIXING_LIST'],
  ['报工记录', '工序报工', '报工单号 工序 报工数量 炭棒批次 生产线 报工人 报工时间 单据状态', 'WO_REPORT'],
  ['质检数据', '品质检验', '检验单号 检验类型 总结论 检验数量 合格数量 不合格数量 检验员 检验日期 单据状态 处理方式', r => checks[r.检验类型]],
  ['QC_BHC', '不合格品处理单(制程)', '单据编号 批次号 不合格品数量 问题描述 处理意见 单据状态', 'QC_BHC'],
  ['QC_BHCP', '不合格品处理单(成品)', '单据编号 批次号 不合格品数量 问题描述 处理意见 单据状态', 'QC_BHCP'],
  ['入库单据', '产成品入库单', '单据编号 单据日期 批次号 实收数量 产品编码 产品名称 单据状态 收敛口径', 'FINISH_IN'],
  ['成品打码', '成品打码', '入库单号 批号 箱序号 装箱数量 箱码 打码单号 炭棒日期 组装日期 打印次数 操作人 打码时间', 'FINISH_IN'],
  ['时间线', '流转时间线', '时间 步骤 操作人 范围'],
].map(([key, title, fields, target]) => ({ key, title, fields: fields.split(' '), target }))

export function matchesRecord(row, query) {
  if (!query.key) return false
  const same = (v, key) => String(v ?? '').trim().toUpperCase() === key.toUpperCase()
  if (query.material && same(row.物料编号 ?? row.材料编码, query.material)
      && same(row.物料批次 ?? row.批号, query.batch)) return true
  return ['领料单号','批号','混料记录号','混料主单号','配料批次号','物料批次','混料单号','单据编号',
    '批次号','框标单号','炭棒批次','二维码内容','入库单号','箱码','打码单号'].some(k => same(row[k],query.key))
}
