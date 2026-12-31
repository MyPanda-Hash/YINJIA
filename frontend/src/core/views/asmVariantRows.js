export const ASM_ROW_KEYS = ['工序', '工序控制内容', '管控要求', '检查比例']

// 编辑副本独立于勾选带入的原始数据。行标识只用于 Vue 渲染，不写入标准库。
export function asmDraftRow(source) {
  const cells = Object.fromEntries(ASM_ROW_KEYS.map(key => [key, String(source?.[key] ?? '')]))
  return { id: Symbol(), cells }
}

export function asmDraftOf(rows) {
  return rows?.length ? rows.map(asmDraftRow) : [asmDraftRow()]
}

export function removeAsmRow(draft, index) {
  draft.splice(index, 1)
  if (!draft.length) draft.push(asmDraftRow())
}

export function asmVariantContent(draft) {
  const rows = []
  for (const { cells } of draft) {
    const row = Object.fromEntries(ASM_ROW_KEYS.map(key => [key, cells[key].trim()]))
    if (!Object.values(row).some(Boolean)) continue
    if (!row.工序) return { error: '请补全工序名称或删除未填完的行' }
    rows.push(row)
  }
  if (!rows.length) return { error: '请至少填写一道工序' }
  return { content: JSON.stringify({ v: 1, rows }) }
}
