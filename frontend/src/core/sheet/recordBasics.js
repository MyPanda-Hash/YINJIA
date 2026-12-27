import { clearSampleColumn } from './sampleCols.js'

export const MIN_SAMPLES = 2
export const MAX_SAMPLES = 6

export function sampleCountOf(head) {
  const n = Number.parseInt(head?.['样品数'], 10)
  return Math.min(MAX_SAMPLES, Math.max(MIN_SAMPLES, Number.isFinite(n) ? n : MIN_SAMPLES))
}

// 纸面统一，保留老单的真实数据键和各表原有字段长度。压降精度的“测试时间”已用于明细。
const layouts = {
  RD_FILTER_EFF: { name: '功能性滤效', objectiveLen: 2000 },
  RD_ALKALINE: { name: '碱性', spec: '炭棒尺寸', specLen: 100, objectiveLen: 500 },
  RD_MINERAL: { name: '矿化', spec: '产品规格', specLen: 100, objective: '本次试验目的' },
  RD_ANTIBACT: { name: '抑菌', standardLen: 100, timeLen: 100 },
  RD_SCALE: { name: '阻垢性能', spec: '炭棒尺寸', specLen: 100, objectiveLen: 500 },
  RD_RO_PROTECT: { name: 'RO保护', background: '测试背景/目的', spec: '产品名/规格', backgroundLen: 1000 },
  RD_SOAK: { name: '浸泡安全', timeLen: 100 },
  RD_DROP_PREC: { name: '压降、精度', spec: '炭棒尺寸', specLen: 100, time: '本次测试时间', requirementsLen: 500 },
}

// 测试申请单、加标水的单据链接仅接受这八种记录表。
export const recordPanelCodes = Object.freeze(Object.keys(layouts))
export const recordPanelName = code => recordPanelCodes.includes(code) ? layouts[code].name : ''

export function recordBasicRows(panelCode) {
  const cfg = layouts[panelCode]
  if (!cfg) return []
  return [
    { label: '测试目的/背景', key: cfg.background || '测试目的/背景', max: cfg.backgroundLen || 500 },
    { label: '规格', key: cfg.spec || '规格', max: cfg.specLen || 200 },
    { label: '样品配方', key: '样品配方', sample: true, max: panelCode === 'RD_FILTER_EFF' ? 300 : 1000 },
    { label: '样品信息', key: '样品信息', sample: true, max: 1000, firstTwo: panelCode === 'RD_FILTER_EFF' ? 2000 : 1000 },
    { label: '测试要求', key: '测试要求', max: cfg.requirementsLen || 1000 },
    { label: '测试标准', key: '测试标准', max: cfg.standardLen || 300 },
    { label: '测试时间', key: cfg.time || '测试时间', max: cfg.timeLen || 200 },
    { label: '本次实验目的', key: cfg.objective || '本次实验目的', max: cfg.objectiveLen || 1000 },
  ]
}

/** 只清当前表按样品展开的字段。其他七表的明细结构与样品列数相互独立。 */
export function resizeRecordSamples(panelCode, head, delta) {
  const current = sampleCountOf(head)
  const next = current + delta
  if (!head || !layouts[panelCode] || Math.abs(delta) !== 1 || next < MIN_SAMPLES || next > MAX_SAMPLES) return false
  if (next < current) {
    if (panelCode === 'RD_FILTER_EFF') clearSampleColumn(head, current)
    else {
      for (const row of recordBasicRows(panelCode)) {
        if (row.sample) head[row.key + current] = ''
      }
    }
  }
  head['样品数'] = String(next)
  return true
}
