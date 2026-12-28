import { CONVERTED_SLOTS, DEFAULT_LENGTH_TOL, GLUE_SLOTS, SLOT_COUNT } from './recipeConstants.js'
import { blankRecipeRow, editRowsFrom, RECIPE_INPUT_KEYS } from './recipeRows.js'

export const PARAM_FIELDS = [
  { key: 'cavities', label: '一切几', def: 1 },
  { key: 'conversion_ratio', label: '折算比', def: 0.5 },
  { key: 'length_tol_low', label: '成型长度公差下限mm', def: DEFAULT_LENGTH_TOL },
  { key: 'length_tol_high', label: '成型长度公差上限mm', def: DEFAULT_LENGTH_TOL },
  { key: 'demold_low_factor', label: '脱模下限漂移系数', def: 1 },
  { key: 'demold_high_factor', label: '脱模上限漂移系数', def: 1 },
]
export const builtinDefaults = () => Object.fromEntries(PARAM_FIELDS.map((f) => [f.key, String(f.def)]))
const paramKeys = PARAM_FIELDS.map((f) => f.key)
const text = (v) => String(v ?? '')
const inputs = (row, keys) => Object.fromEntries(keys.map((k) => [k, text(row[k])]))

// 老账套的「默认」条目可能带有上次试算的切数、公差。产品专用模板与本单快照仍优先。
export function recipeTemplateForm(template, isProduct) {
  const form = builtinDefaults()
  for (const key of paramKeys) {
    if (!isProduct && ['cavities', 'length_tol_low', 'length_tol_high'].includes(key)) continue
    if (template?.[key] != null) form[key] = text(template[key])
  }
  return form
}

// 新单可能没有纸面行，也可能带有预铺的空行。旧单紧凑排列的物料不可按序号重分类。
export function initialRecipeRows(rows) {
  const draft = editRowsFrom(rows)
  const filled = (r) => RECIPE_INPUT_KEYS.some((k) => text(r[k]).trim())
  if (draft.length < SLOT_COUNT && draft.some(filled)) return draft
  while (draft.length < SLOT_COUNT) draft.push(blankRecipeRow())
  for (const i of GLUE_SLOTS) if (!filled(draft[i])) draft[i]['物料种类'] = '胶粉'
  for (const i of CONVERTED_SLOTS) if (!filled(draft[i])) draft[i]['物料种类'] = '功能料-颗粒'
  return draft
}

// 含水率的保存和引擎入参均按料位，编辑控件按物料行显示。
export function powderRows(slots, rows) {
  return slots.map((s) => s.group === '粉料' && s.rowIndex >= 0 ? rows[s.rowIndex] : null)
}

// 保留输入原文、空行和料位顺序。补差、克重、比例和纸面行 id 都不属于本次输入。
export function encodeRecipeInputs({ form, workshop, model, rows, moisture }) {
  return JSON.stringify({
    version: 1,
    form: inputs(form, paramKeys),
    workshop: text(workshop),
    model: text(model),
    rows: rows.map((row) => inputs(row, RECIPE_INPUT_KEYS)),
    moisture: Array.from({ length: SLOT_COUNT }, (_, i) => text(moisture[i])),
  })
}

const isText = (v) => typeof v === 'string'
const hasKeys = (row, keys) => row && keys.every((k) => isText(row[k]))

export function decodeRecipeInputs(content, sheetRows = []) {
  if (content === null) return null
  const v = JSON.parse(content)
  if (v?.version !== 1 || !hasKeys(v.form, paramKeys) || !isText(v.workshop) || !isText(v.model)
      || !Array.isArray(v.rows) || !v.rows.every((r) => hasKeys(r, RECIPE_INPUT_KEYS))
      || !Array.isArray(v.moisture) || v.moisture.length !== SLOT_COUNT || !v.moisture.every(isText)) {
    throw new Error('Invalid recipe inputs')
  }
  // 只取同位置同物料的纸面旧值给回填预览，绝不把另一物料的结果搬过来。
  const rows = v.rows.map((r, i) => {
    const old = sheetRows[i]
    const same = old && ['物料种类', '物料编号', '物料名称'].every((k) => text(old[k]) === r[k])
    return { ...(same ? old : {}), ...inputs(r, RECIPE_INPUT_KEYS) }
  })
  return { form: inputs(v.form, paramKeys), workshop: v.workshop, model: v.model, rows, moisture: v.moisture }
}

// HTTP 200 也可能带业务错误。只有服务端事务中回读的原串相同，才允许显示保存成功。
const moldUrl = '/px/moldRecipeInputs'
function verifiedContent(res) {
  const content = res?.data?.content
  if (res?.code !== 200 || !(isText(content) || content === null)) throw new Error('Recipe read failed')
  return content
}
export async function readRecipeInputs(request, docNo, url = moldUrl) {
  return verifiedContent(await request.get(url, { params: { docNo } }))
}
export async function saveRecipeInputs(request, docNo, content, previous, url = moldUrl) {
  if (!docNo || previous === undefined) throw new Error('Missing recipe context')
  const saved = verifiedContent(await request.post(url, { docNo, content, previous }))
  if (saved !== content) throw new Error('Recipe verification failed')
  return saved
}
