import { parseBarcode } from '../../business/scanPick.js'
import { finishRequestId } from '../../business/finishLabel.js'

// 申请不锁批次，码上的箱量也不能当作请领数量。
export function requestMaterialCode(raw) {
  const parsed = parseBarcode(raw)
  return parsed.ok && !parsed.code.includes('@') ? parsed.code : ''
}

export function validQuantity(value) {
  const text = String(value ?? '').trim()
  return /^(?:\d+(?:\.\d{0,4})?|\.\d{1,4})$/.test(text) && Number(text) > 0 && Number(text) < 1e14
}

// 只接收与扫码值一致的档案，重复扫描保留现场已填数量。
export function addMaterial(lines, code, material) {
  const key = String(material?.物料编码 ?? '').trim()
  if (!key || key.toUpperCase() !== code.toUpperCase()) return 'missing'
  if (lines.some(row => row.物料编码.toUpperCase() === key.toUpperCase())) return 'duplicate'
  lines.push({ ...material, 物料编码: key, 数量: '' })
  return 'added'
}

export function requestDraft(lines, deptId) {
  if (!lines.length || !lines.every(line => validQuantity(line.数量))) return null
  return {
    部门id: Number(deptId) || null,
    明细: lines.map(line => ({ 物料编码: line.物料编码, 数量: Number(line.数量) })),
  }
}

// 未收到回执前，重试相同内容时沿用请求标识。只在本页保留本次申请。
export function createRequest(draft, previous, makeId = finishRequestId) {
  const key = JSON.stringify(draft)
  const id = previous?.key === key ? previous.body.请求标识 : makeId()
  return { key, body: { 请求标识: id, ...draft } }
}

export function changeRequest(target, amount) {
  if (!target) return null
  const { doc, line, action } = target
  if (!doc.id || !line.id || doc.版本 == null || doc.版本 === '') return null
  const body = { id: doc.id, 版本: doc.版本, 明细id: line.id }
  if (action === 'withdraw') return Number(line.待发数量) > 0 ? body : null
  return action === 'add' && validQuantity(amount) ? { ...body, 数量: Number(amount) } : null
}
