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

/**
 * 两面的定义(数组顺序 = 拍照顺序:先流程卡、后配料表)。
 *
 * 🔴 2026-12-08 用户口径(原话):「这里不要叫正反叫流程卡和配料表」。
 *   ⇒ **只改称呼,不改数据**:`field` 仍是物理/附件锚点用的 `正面照片` / `反面照片`
 *     (rd_selfmade_detail 的两列、yj_attachment 的 `正面照片-<行id>` 锚点、后端
 *     SelfmadePhotoService 的 FACE_FRONT/FACE_BACK 全部不动 —— 改了就是存量照片全部失联)。
 *   `label` / `short` 只用于显示,「正面」= 流程卡面、「反面」= 配料表面。
 */
export const FACES = Object.freeze([
  { key: 'front', field: '正面照片', label: '流程卡', short: '流' },
  { key: 'back', field: '反面照片', label: '配料表', short: '配' },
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

/**
 * 列表三段的顺序(2026-12-08 用户口径):
 *   ① `noBatch` 没有子批次 —— 回电脑端补;
 *   ② `shoot`   还有没拍完的件 —— 这是现场真正要干的活,排最后那段之前;
 *   ③ `done`    照片数量完整 —— **单独一段、放在最下方**,可折叠。
 */
export const LIST_GROUPS = Object.freeze(['noBatch', 'shoot', 'done'])

/**
 * 这一张单是不是「已拍照完成(照片数量完整)」。
 *
 * <p>判据只有一条:**子批次行数 > 0 且 完成行数 == 行数**,即每一件两面都齐了。
 * 没有子批次的单不算完成(它压根没东西可拍,不能因为 0/0 就混进「已完成」里)。
 */
export function docComplete(doc) {
  const total = Number(doc?.行数) || 0
  const done = Number(doc?.完成行数) || 0
  return total > 0 && done >= total
}

/**
 * 段归属:一张卡片落在 ①没录子批次 / ②待拍 / ③已完成 哪一段。
 * @returns {'noBatch'|'shoot'|'done'}
 */
export function listGroupOf(doc) {
  if ((Number(doc?.行数) || 0) <= 0) return 'noBatch'
  return docComplete(doc) ? 'done' : 'shoot'
}

/**
 * **打平列表**:三段按 {@link LIST_GROUPS} 顺序拼好 + 记下段边界,并**剔除折叠段的行**。
 *
 * <p>为什么打平而不是每段一个 `<section>`:模板里卡片那段 `v-for` 只写一次(三段复用同一套
 * 卡片样式),折叠只需要把某一段的行从结果里去掉 —— 用 `sections` 里每段的 `from/to/rows`
 * 去 `slice` 就行,不必在模板里复制三遍卡片。
 *
 * <p>🔴 行号会跟着变,所以每段记的是**打平后的下标区间**,不是原始数组下标。
 *
 * @param {Array<object>} docs 后端 /px/selfmade/docs 的行
 * @param {Object<string,boolean>} [collapsed] 段 → 是否收起(缺省=展开)
 * @param {(doc:object)=>boolean} [keep] 额外过滤(列表这里传「只留已保存」的判据)
 * @returns {{rows:Array<object>, sections:Array<{key:string, label:string, total:number,
 *           done:number, complete:boolean, collapsed:boolean, from:number, to:number}>}}
 */
export function groupDocs(docs, collapsed = {}, keep = null) {
  const arr = (Array.isArray(docs) ? docs : []).filter((d) => d && (!keep || keep(d)))
  const buckets = { noBatch: [], shoot: [], done: [] }
  for (const d of arr) buckets[listGroupOf(d)].push(d)
  const LABEL = { noBatch: '没录子批次', shoot: '待拍照', done: '已拍照完成' }
  const rows = []
  const sections = []
  for (const key of LIST_GROUPS) {
    const list = buckets[key]
    const from = rows.length
    const isCollapsed = !!collapsed[key]
    if (!isCollapsed) rows.push(...list)
    sections.push({
      key,
      label: LABEL[key],
      total: list.length,
      // 段标题右边那个数:②看「已完成件数 / 总件数」,③看「单据张数」,①只需要条数
      done: key === 'shoot'
        ? list.reduce((s, d) => s + (Number(d.完成行数) || 0), 0)
        : (key === 'done' ? list.length : 0),
      complete: key === 'done',
      collapsed: isCollapsed,
      from,
      to: from + (isCollapsed ? 0 : list.length),
    })
  }
  return { rows, sections }
}

/**
 * 「只显示已保存的单据」的判据(2026-12-08 用户口径:「现在显示的垃圾单据太多了」)。
 *
 * <p>口语里的「已保存」= 电脑端录完、点过「保存」的那张单,而不是「保存为草稿」存一半的空壳。
 * 三条任一满足即算:① 后端给了 `已保存:true`(yj_doc_status.saved='Y');
 * ② 这张单已经拍过照片(`已拍数 > 0`)—— 手机上拍了一半的单**绝不能**因为没保存就消失;
 * ③ 子批次行 > 0 且 **每一行的子批次号都填了**(电脑端录完整的样子)。
 *
 * <p>只挡掉「没有子批次 / 子批次一行都没填」的半成品:那类单点进去确实什么都拍不了,
 * 用户说的「垃圾单据」就是它们。没拍完但有内容的单仍然留在「待拍照」段里。
 *
 * @param {object} doc 后端 /px/selfmade/docs 的一行
 */
export function isSavedDoc(doc) {
  if (!doc) return false
  if (doc.已保存 === true || doc.已保存 === 'true' || doc.已保存 === 'Y') return true
  if ((Number(doc.已拍数) || 0) > 0) return true
  return (Number(doc.已填子批次行数) || 0) > 0
}
