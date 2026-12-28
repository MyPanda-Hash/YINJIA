import { ROW_KINDS } from './calcEngine.js'
import { isGramRow } from './designUnits.js'

export const inputUrl = '/px/xSinterRecipeInputs'
const INPUT_KEYS = [
  'rodOuter', 'rodInner', 'shipLength', 'dieOutlet', 'rodDiameter',
  'granuleFactor', 'lengthFix', 'densLow', 'densHigh',
]
/** 表单键 → 单据头的字段 label（顺序即回填顺序） */
export const HEAD_MAP = {
  rodOuter: '炭棒外径', rodInner: '炭棒内径', shipLength: '炭棒出货长度',
  dieOutlet: '模具出料口内径', rodDiameter: '中心杆外径',
  granuleFactor: '颗粒物料折算系数', lengthFix: '成型修正长度参数mm',
  densLow: '密度参数下限', densHigh: '密度参数上限',
}
const DEFAULTS = { granuleFactor: '0.65', lengthFix: '0.5', densLow: '0.55', densHigh: '0.64' }


export function sheetForm(head) {
  return Object.fromEntries(INPUT_KEYS.map((k) => {
    const v = String(head[HEAD_MAP[k]] ?? '')
    return [k, v.trim() ? v : DEFAULTS[k] ?? '']
  }))
}

// 纸面保存时已去掉空行并重排序号。按料位复原，不能把第三行胶粉塞到粉料3。
// 未命名的旧行按原顺序补空位，预铺的空白行不占位。
export function sheetSlots(rows) {
  const slots = Array(ROW_KINDS.length).fill(null)
  const rest = []
  for (const r of [...rows].sort((a,b) => Number(a.序号 || 0) - Number(b.序号 || 0))) {
    const slot = { code: String(r.物料编号 ?? ''), name: String(r.物料名称 ?? ''), design: String(r.设计添加量 ?? '') }
    if (!Object.values(slot).some(v => v.trim())) continue
    const i = ROW_KINDS.indexOf(String(r.物料种类 ?? '').trim())
    if (i >= 0 && !slots[i]) slots[i] = slot
    else rest.push(slot)
  }
  return slots.map(slot => slot ?? rest.shift() ?? { code: '', name: '', design: '' })
}

export function encodeInputs(form, lines) {
  return JSON.stringify({ version: 1, form, rows: lines.map(({ code, name, design }) =>
    ({ code: code ?? '', name: name ?? '', design: design ?? '' })) })
}

function valid(obj, keys) {
  return obj && Object.keys(obj).length === keys.length && keys.every(k => typeof obj[k] === 'string')
}

export function decodeInputs(content) {
  const value = JSON.parse(content)
  if (value?.version !== 1 || !valid(value.form, INPUT_KEYS) || !Array.isArray(value.rows)
      || value.rows.length !== ROW_KINDS.length || !value.rows.every(r => valid(r, ['code', 'name', 'design']))) {
    throw new Error('Invalid X sinter inputs')
  }
  return value
}

export function percentValue(value) {
  return String(value ?? '').trim().replace(/[%％\s]+$/u, '')
}

// 允许先保存部分输入，但不可把无法解析的参数按 0 参与试算。
export function validRecipeNumbers(form, lines) {
  const numeric = v => /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(v) && Number.isFinite(Number(v))
  const valid = (value, ratio = false) => {
    const text = String(value ?? '').trim()
    if (!text) return true
    const raw = ratio ? text.replace(/[%％]$/, '').trim() : text
    return numeric(raw.replace(/(\d),(?=\d{3}(?:,|\.|$))/g, '$1'))
  }
  return INPUT_KEYS.every(key => valid(form[key])) &&
    lines.every((row, i) => valid(row.design, !isGramRow(ROW_KINDS[i])))
}
