/**
 * selfmadePhoto.js — 「手机扫码 · 自制料制程拍照录入」的**纯逻辑**(2026-12-05)
 *
 * 【用户口径】
 *   「自制料制成拍照录入:和已有开放的开发模板里的一样,现在客户需要选择比如多个子批次号可以按顺序拍照
 *    (需要在电脑上新增并且已经保存,登录手机后才可以看到,一个子批次号有正反两面要照,然后再到下一个。
 *    并且要方便拍错修改)。」
 *
 * 【与「实验室记录手机登记」同一套骨架】(business/labMobile.js)
 *   · 单据与明细行都是**电脑端同一张单**(RD_SELFMADE / rd_selfmade_head|detail),不另建表;
 *   · 照片走既有附件服务,锚点 = `正面照片-<明细行 id>` / `反面照片-<明细行 id>`
 *     —— 与实验室记录页的 `手机照片-<行 id>` 完全同构,服务端据此只回填那一行;
 *   · 本文件只放**顺序与状态**的判定(哪一件该拍、这一面拍没拍、进度多少),页面只管相机与请求。
 *
 * 【"按顺序拍照"的判据】
 *   一件 = 子批次行,要拍两面:先正面、后反面,两面都有才算这一件完成,然后自动跳下一件。
 *   `nextPhotoTask` 永远是"最靠前的那一件里还没拍的那一面"—— 拍错重拍(删掉再拍)不影响顺序。
 */

/** 两面的定义(数组顺序 = 拍照顺序:先正后反) */
export const FACES = Object.freeze([
  { key: 'front', field: '正面照片', label: '正面', short: '正' },
  { key: 'back', field: '反面照片', label: '反面', short: '反' },
])

/** 这一件有没有拍这一面(照片列里是 `、` 分隔的文件名串) */
export function hasPhoto(row, faceKey) {
  const face = FACES.find((f) => f.key === faceKey)
  if (!face) return false
  return String(row?.[face.field] ?? '').trim() !== ''
}

/** 照片文件名数组(一列可能多张;UI 只展示第一张缩略) */
export function photoNames(row, faceKey) {
  const face = FACES.find((f) => f.key === faceKey)
  if (!face) return []
  return String(row?.[face.field] ?? '')
    .split('、')
    .map((s) => s.trim())
    .filter(Boolean)
}

/** 附件锚点(面 + 明细行 id);行没有 id 时返回空串(前端据此提示"先保存单据") */
export function anchorOf(faceKey, rowId) {
  const face = FACES.find((f) => f.key === faceKey)
  const id = Number(rowId)
  if (!face || !Number.isFinite(id) || id <= 0) return ''
  return `${face.field}-${id}`
}

/** 这一件的拍照进度:{front, back, done} */
export function rowProgress(row) {
  const front = hasPhoto(row, 'front')
  const back = hasPhoto(row, 'back')
  return { front, back, done: front && back }
}

/**
 * 整张单的进度。
 * @param {Array<object>} rows 明细行(按 序号 升序)
 * @returns {{total:number, done:number, front:number, back:number, shot:number, percent:number}}
 */
export function photoProgress(rows) {
  const arr = Array.isArray(rows) ? rows : []
  let front = 0
  let back = 0
  let done = 0
  for (const r of arr) {
    const p = rowProgress(r)
    if (p.front) front += 1
    if (p.back) back += 1
    if (p.done) done += 1
  }
  const total = arr.length
  const shot = front + back
  const percent = total > 0 ? Math.round((done / total) * 100) : 0
  return { total, done, front, back, shot, percent }
}

/**
 * **下一张该拍什么**:最靠前的、还没拍完的那一件里,按「先正后反」缺的那一面。
 *
 * @param {Array<object>} rows 明细行(按 序号 升序,页面保证)
 * @param {number} [from] 从第几行开始找(负数/超界自动归一)—— 用于「拍下一件」时从当前件之后找
 * @returns {{rowIndex:number, row:object, face:string, faceLabel:string, anchor:string}|null}
 *          全部拍完 ⇒ null
 */
export function nextPhotoTask(rows, from = 0) {
  const arr = Array.isArray(rows) ? rows : []
  const start = Math.min(Math.max(Number(from) || 0, 0), Math.max(arr.length - 1, 0))
  for (let i = start; i < arr.length; i += 1) {
    const row = arr[i]
    if (!row) continue
    const p = rowProgress(row)
    const missing = FACES.find((f) => !p[f.key])
    if (!missing) continue
    return {
      rowIndex: i,
      row,
      face: missing.key,
      faceLabel: missing.label,
      anchor: anchorOf(missing.key, row?.行id ?? row?.id),
    }
  }
  // 从 from 往后没有了:再从头扫一遍(中间有被重拍清空的件)
  if (start > 0) return nextPhotoTask(arr, 0)
  return null
}

/** 这一件还剩哪几面没拍(给卡片上的小标签用) */
export function missingFaces(row) {
  return FACES.filter((f) => !hasPhoto(row, f.key)).map((f) => f.key)
}

/**
 * 单据列表卡片的状态文案判据。
 * @param {object} doc 后端 /px/selfmade/docs 的一行({行数, 完成行数})
 */
export function docPhotoState(doc) {
  const total = Number(doc?.行数) || 0
  const done = Number(doc?.完成行数) || 0
  if (total === 0) return { text: '无子批次', done: 0, total: 0, complete: false }
  if (done >= total) return { text: '已拍完', done, total, complete: true }
  return { text: '待拍照', done, total, complete: false }
}

/**
 * 列表卡片上那行「能不能拍」的判据(2026-12-07 用户报「怎么有这么多空数据」后加的)。
 *
 * 用户口径:「实际我看服务器只有两个未拍摄的」—— 所以列表里不该出现点进去什么都拍不了的卡。
 * 一张单能不能拍只看一件事:**有没有子批次行**(`行数 > 0`)。
 *
 * 行数为 0 的两种来路都给出**可操作**的说法,而不是原来那句含糊的「无子批次」:
 *   · 头表填过内容、明细是空的 ⇒ 「没录子批次」:回电脑端补子批次;
 *   · 连材料名/主批次都是空的   ⇒ 「空单据」:电脑端「新增」只建了一张空壳,回电脑端填写保存或删除。
 * 后端已把「只有单号 + 日期」的空壳挡在列表之外(见 SelfmadePhotoService.docs),
 * 这一层是**第二道**:手填了材料名但没加子批次的单仍然会列出来,此时必须说清楚点进去也拍不了。
 *
 * @param {object} doc 后端 /px/selfmade/docs 的一行({行数, 材料名, 主批次})
 * @returns {{canShoot:boolean, tone:'ok'|'warn'|'blank', text:string}}
 */
export function docShootable(doc) {
  const total = Number(doc?.行数) || 0
  if (total > 0) return { canShoot: true, tone: 'ok', text: '' }
  // 卡片上用 '—' 顶空值,判空时也要把它当空(否则"空壳"会被当成"填了材料名")
  const filled = (v) => {
    const s = String(v ?? '').trim()
    return s !== '' && s !== '—'
  }
  const named = filled(doc?.材料名) || filled(doc?.主批次)
  if (named) return { canShoot: false, tone: 'warn', text: '没录子批次' }
  return { canShoot: false, tone: 'blank', text: '空单据' }
}
