// MIX_BOM 的表头在列表和独立表单分别用 dataName、code 取值。
// 只替换传给 tt() 的显示文字，保留默认值、保存和历史清单使用的原键。
const KEY = '超额数量%'
const LABEL = '允许投料误差(±%)'

export function withMixBomLabels(panelCode, payload) {
  if (panelCode !== 'MIX_BOM' || !payload) return payload
  const result = { ...payload }
  const schema = payload.dataSchema
  if (Array.isArray(schema?.fields)) {
    const fields = schema.fields.map(f => f.dataName === KEY ? { ...f, displayName: LABEL } : f)
    result.dataSchema = { ...schema, fields }
  }
  if (Array.isArray(payload.meta)) {
    result.meta = payload.meta.map(f => f.code === KEY ? { ...f, name: LABEL } : f)
  }
  return result
}
