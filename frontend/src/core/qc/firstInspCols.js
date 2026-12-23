/**
 * firstInspCols.js — 首件检验单(QC_FIRST_INSP)「测试项目 = 一列」的**列模型单一真源**。
 *
 * 用户口径(2026-10-15 第二轮):
 *   「修改当前页面为如图所示,测试项目需要可新增,也就是新增列即可」。
 * 即纸张是图片那种「样品序号 × 测试项目」矩阵:每个测试项目一列,列上是它的名称/单位与标准行,
 * 列下是 1#..8# 八个样品的实测格。**新增一个测试项目 = 新增一列**,不用改表结构:
 * 明细本来就是长表(一行 = 一个「行类型 × 样品 × 检验列」),加列只是多写「1 行标准 + 8 行样品」。
 *
 * 【为什么独立成纯模块】列的去重、序号分配、单位推导、列的删除与重命名都必须在
 * **纯函数**上可测(组件里做就只能靠点界面验证)。列键(key)是数据键,列名(label)只是显示,
 * 两者分开:改列名不该让历史数据丢列,故 rename 只改 label、key 一律不动。
 */

/** 纸张固定 8 个样品行(图片:1#..8#) */
export const SAMPLE_COUNT = 8

/** 图片上的四个分组(新增列落到最后那组;组的先后 = 纸张上的先后) */
export const GROUP_ORDER = ['表观及脱粉', '尺寸及重量', '强度', '压降']

/**
 * 「表观及脱粉」那两列(勾选式)的识别口径 —— **按列名认**(自定义列不误判),key 只作兜底。
 * 列名变体照契约文档写:表观状态 / 脱粉情况 / **炭粉情况**(纸面同一列的另一种叫法)。
 * 组件(渲染勾选式 / 画底色 / 标准行只读)、可填判据、Excel 导出**共用这一个函数**,别在别处再写一份正则。
 */
export const CHECK_COL_KEYS = ['appearance', 'depowder']

/** 这一列是不是「表观及脱粉」那种勾选式列(炭棒表观状态 / 炭棒脱粉情况(炭粉情况),即纸面前两列) */
export function isCheckColumn(col) {
  const label = String(col?.label ?? '')
  const key = String(col?.key ?? '')
  return /表观状态|表观|粘模|脱粉|炭粉情况/.test(label) || CHECK_COL_KEYS.includes(key)
}

/**
 * 纸面「可填样品行」矩阵(**第十一轮 2026-11-15 现行口径**,唯一真源见
 * `docs/design/首件检验单-可填范围.md`;初版逐格量色自用户给的原图)。
 *
 * 用户口径:「**没有黄色的格子就打上斜杠、不可填写**,对应的表格改成黄色」——
 * 纸面上黄格(#FFF3CA)才是要填的格,白格一律打 `/`。四对样品行按**列名**认:
 *
 *   表观状态 / 脱粉情况(勾选式)   → 1#、2#
 *   外径 / 内径 / 长度 / 重量        → 3#、4#
 *   跌落 / 挤压强度(抗压强度)       → 5#、6#
 *   压降                  → 7#、8#
 *   认不出列名的新增列               → 按**分组**兜底(见 {@link GROUP_SAMPLE_PAIRS})
 *
 * ⚠ 与第十轮(2026-11-14、照原图)的差别 = **挤压强度从 7#/8# 上移到 5#/6#**:
 *   用户 2026-11-15 口径「把挤压强度的格子提上去」(追问后选「和跌落强度同一对样品行」)
 *   ⇒ 强度组两项(跌落、挤压)同记 5#/6# 两支样品;压降仍在 7#/8#。
 * ⚠ 第九轮「只限前两列、其余列八行全开」的口径已被第十轮推翻,别再照抄。
 */
export const PAPER_SAMPLE_PAIRS = Object.freeze({
  check: Object.freeze([1, 2]),   // 表观及脱粉(勾选式两列)
  size: Object.freeze([3, 4]),    // 尺寸及重量(外径/内径/长度/重量)
  drop: Object.freeze([5, 6]),    // 跌落 / 挤压强度(强度组同一对)
  last: Object.freeze([7, 8]),    // 压降 / 浊度 / 认不出列名时的兜底
})

/**
 * 认不出列名的新增列按**分组**兜底(纸面四组各一对;未知分组落最后一对 ——
 * 与纸面「压降」同侧,不让人凭空多填)。
 */
export const GROUP_SAMPLE_PAIRS = Object.freeze({
  表观及脱粉: PAPER_SAMPLE_PAIRS.check,
  尺寸及重量: PAPER_SAMPLE_PAIRS.size,
  强度: PAPER_SAMPLE_PAIRS.drop,
  压降: PAPER_SAMPLE_PAIRS.last,
})

/**
 * 本列可填哪两个样品行(组件渲染、提示话术、底色、Excel 导出**共用**这一个判据,
 * 别再在别处写一份样品范围)。
 *
 * 认列顺序(先列名、后分组 —— 契约 §一 的口径):
 *   ① 勾选式那两列 ⇒ {@link isCheckColumn}(按列名认、key 兜底);
 *   ② 尺寸四项 / 跌落 / 挤压强度 / 压降 / 浊度 ⇒ 各自那一对;
 *   ③ 认不出列名 ⇒ 按**分组**兜底({@link GROUP_SAMPLE_PAIRS}),未知分组 7#/8#。
 * @param {{label?:string,key?:string,group?:string}} col 测试项目列
 * @returns {number[]} 可填的两个样品序号(1..8;返回的是冻结常量,**别就地改**)
 */
export function sampleRowsOf(col) {
  if (isCheckColumn(col)) return PAPER_SAMPLE_PAIRS.check
  const label = String(col?.label ?? '')
  if (/外径|内径|长度|重量/.test(label)) return PAPER_SAMPLE_PAIRS.size
  if (/跌落/.test(label)) return PAPER_SAMPLE_PAIRS.drop
  // 挤压强度 / 抗压强度:2026-11-15 起与「跌落」同一对(强度组两支样品)
  if (/挤压|抗压/.test(label)) return PAPER_SAMPLE_PAIRS.drop
  if (/压降|压缩/.test(label)) return PAPER_SAMPLE_PAIRS.last
  if (/浊度/.test(label)) return PAPER_SAMPLE_PAIRS.last
  return GROUP_SAMPLE_PAIRS[String(col?.group ?? '')] || PAPER_SAMPLE_PAIRS.last
}

/**
 * 这一格(样品行 × 列)能不能填 —— 「可填 = 本列那两行」(纸面黄格)。
 * 组件(渲染/底色/提示)、Excel 导出**共用**这一个判据。
 * @param {number|string} sample 样品序号(1..8)
 * @param {{label?:string,key?:string,group?:string}} col 测试项目列
 */
export function isFillableCell(sample, col) {
  const n = Number(sample)
  if (!Number.isFinite(n) || n < 1 || n > SAMPLE_COUNT) return false
  return sampleRowsOf(col).includes(n)
}

/**
 * 契约文档(`docs/design/首件检验单-可填范围.md` §二)里的名字 ——
 * 与 {@link isFillableCell} **同一个函数**,只是方便照文档找代码的人。
 */
export const isFillableSample = isFillableCell

/** 明细行类型:标准行 / 样品行 */
export const ROW_STANDARD = '标准'
export const ROW_SAMPLE = '样品'

export const SHEET_SECTION = '首件检验'

/**
 * 图片《炭棒成型车间首件检验记录表》上的 **9 个测试项目**(分组 · 列名 · 数据键 · 单位)。
 * 用户口径(2026-10-15 第三轮):「当前测试项目把这些先填充进去就可以了,不需要空着什么都没有」
 * ⇒ 新建的首件检验单要**一打开就带着这 9 列**,不能是一张空表。
 *
 * ⚠ 与后端 `FirstInspItems.DEFS` **必须一致**(同一张图纸;后端负责按《成型工艺清单》把"标准"填上,
 *   前端这份只兜"列本身要先有" —— 新建草稿还没选产品、也就还没有工艺清单可查那一刻)。
 *   两处顺序/键/分组/单位任一改动都要同步,否则会出现"纸面列序与落库列序不一致"。
 * 标准(row.standard)由后端给;前端兜底时留空(表观/脱粉两项图纸上就是「/」)。
 */
export const DEFAULT_TEST_ITEMS = [
  { key: 'appearance', label: '炭棒表观状态', group: '表观及脱粉', unit: '', standard: '/' },
  { key: 'depowder', label: '炭棒脱粉情况', group: '表观及脱粉', unit: '', standard: '/' },
  { key: 'outer', label: '炭棒外径', group: '尺寸及重量', unit: 'mm', standard: '' },
  { key: 'inner', label: '炭棒内径', group: '尺寸及重量', unit: 'mm', standard: '' },
  { key: 'length', label: '炭棒长度', group: '尺寸及重量', unit: 'mm', standard: '' },
  { key: 'weight', label: '炭棒重量', group: '尺寸及重量', unit: 'g', standard: '' },
  { key: 'drop', label: '跌落', group: '强度', unit: '', standard: '' },
  { key: 'compress', label: '挤压强度', group: '强度', unit: 'kgf', standard: '' },
  { key: 'pressure', label: '压降kPa', group: '压降', unit: 'kPa', standard: '' },
]

/**
 * 明细里一列都没有时,把图片上的 9 个测试项目先铺进去(幂等:已有列就原样返回 0)。
 * 只在**可编辑的新草稿**上调用 —— 历史单据(哪怕明细为空)不该被前端擅自灌数据。
 * @param {object} head 单据表头(含 detail.items)
 * @returns {number} 本次铺了几列(0 = 本来就有列,没动)
 */
export function seedDefaultColumns(head) {
  const items = ensureItems(head)
  if (items.length) return 0
  for (const d of DEFAULT_TEST_ITEMS) {
    const maxNo = items.reduce((m, r) => Math.max(m, Number(r?.['行号']) || 0), 0)
    items.push(...rowsForColumn({ key: d.key, label: d.label, group: d.group, standard: d.standard }, maxNo))
  }
  return DEFAULT_TEST_ITEMS.length
}

/**
 * 从明细行折出列清单(按首次出现的先后;同一 key 只认第一行 —— 它是该列的"定义行")。
 * @param {Array<object>} items 明细行
 * @returns {Array<{key:string,label:string,group:string,standard:string,unit:string}>}
 */
export function columnsOf(items) {
  const map = new Map()
  for (const r of items || []) {
    if (!r) continue
    const key = String(r['检验列'] || r['检验项目'] || '').trim()
    if (!key || map.has(key)) continue
    const label = String(r['检验项目'] || key)
    // 历史明细保留原值，纸面、导出、手机共用当前项目与分组。
    if (key === 'turbidity' || /^浊度(?:NTU)?$/i.test(label.trim())) continue
    const group = String(r['项目分组'] || GROUP_ORDER[GROUP_ORDER.length - 1])
    const declared = String(DEFAULT_TEST_ITEMS.find((d) => d.key === key)?.unit || '')
    map.set(key, {
      key,
      label,
      group: group === '浊度及压降' ? '压降' : group,
      standard: String(r['标准'] || r['检验要求'] || ''),
      // 单位优先取**图纸声明**(DEFAULT_TEST_ITEMS 里写死的),再回落"从列名猜"。
      // ⚠ 只靠猜不行:「炭棒外径」列名里没有 mm(图片上那个 mm 是列头单位的小字),
      //   兜底铺列时就会把单位丢掉(单测抓到过)。
      unit: declared || unitOfLabel(label),
    })
  }
  return [...map.values()]
}

/**
 * 按分组把列排好(组的先后按 {@link GROUP_ORDER};组内保持录入先后)。
 * 未知分组(用户自己填的)排在最后,不丢列。
 * @param {Array<object>} cols {@link columnsOf} 的结果
 */
export function groupsOf(cols) {
  const known = GROUP_ORDER.filter((g) => cols.some((c) => c.group === g))
  const extra = [...new Set(cols.filter((c) => !GROUP_ORDER.includes(c.group)).map((c) => c.group))]
  return [...known, ...extra]
}

/** 列头单位:能一眼从列名看出来的就写出来(图片上「炭棒外径mm」「浊度NTU」「压降kPa」就是这个意思) */
export function unitOfLabel(label) {
  const s = String(label || '')
  if (/kPa/i.test(s)) return 'kPa'
  if (/NTU/i.test(s)) return 'NTU'
  if (/kgf/i.test(s)) return 'kgf'
  if (/mm/.test(s)) return 'mm'
  if (/cm/.test(s)) return 'cm'
  if (/(^|[^a-z])g($|[^a-z])/i.test(s) || /重量|克重/.test(s)) return 'g'
  return ''
}

/**
 * 列头的**显示文字**:列名 + 单位,但单位不重复 ——
 * 图纸上「浊度NTU」「压降kPa」这类列名里**已经带了单位**,再后缀一个括号就成了
 * 「浊度NTU(NTU)」(纸面/打印/Excel 导出三处都会现形,实测抓到)。
 * @param {{label?:string,unit?:string}} col
 */
export function columnHeadText(col) {
  const label = String(col?.label ?? '')
  const unit = String(col?.unit ?? '')
  if (!unit) return label
  return label.toLowerCase().includes(unit.toLowerCase()) ? label : `${label}(${unit})`
}

/**
 * 新列的数据键:测试项目名(用户填什么就是什么,便于列表页看懂)。
 * 同名时补 -2/-3…(不改已存在的列)。
 * @param {Array<object>} cols 现有列
 * @param {string} label 新列名
 */
export function nextColumnKey(cols, label) {
  const base = String(label || '').trim() || '新测试项目'
  const used = new Set((cols || []).map((c) => String(c.key)))
  if (!used.has(base)) return base
  for (let i = 2; i < 1000; i++) {
    const k = `${base}-${i}`
    if (!used.has(k)) return k
  }
  return `${base}-${Date.now()}`
}

/** 新列名(空名给个可改的占位) */
export function nextColumnLabel(cols) {
  const used = new Set((cols || []).map((c) => String(c.label)))
  for (let i = 1; i < 1000; i++) {
    const n = `测试项目${i}`
    if (!used.has(n)) return n
  }
  return `测试项目${Date.now()}`
}

/**
 * 造一列的明细行:1 行「标准」+ 8 行「样品」。
 * 与后端 FirstInspItems 落库的行键完全一致(表区/行类型/样品序号/检验列/检验项目/项目分组/标准/实测数值/结果判断/行号/备注)。
 * @param {{key:string,label:string,group:string,standard?:string}} col
 * @param {number} [lastNo] 当前明细里**已有**的最大行号(新列从它 +1 开始;缺省 0 ⇒ 从 1 开始)
 */
export function rowsForColumn(col, startNo = 0) {
  const rows = [rowOf(ROW_STANDARD, '标准', 0, col)]
  for (let i = 1; i <= SAMPLE_COUNT; i++) rows.push(rowOf(ROW_SAMPLE, `${i}#`, i, col))
  // 行号 = 起始号 + 本行序号:第一行是 startNo+1 —— 传进来的 startNo 是"当前**最后**一个行号",
  // 若直接当起点会让新列的标准行与上一列的末行撞号(单测「加第二列行号不撞」抓到过)。
  rows.forEach((r, i) => { r['行号'] = startNo + i + 1 })
  return rows
}

function rowOf(type, sample, sampleNo, col) {
  return {
    表区: SHEET_SECTION,
    行类型: type,
    样品序号: sample,
    检验列: col.key,
    检验项目: col.label,
    项目分组: col.group,
    标准: type === ROW_STANDARD ? String(col.standard || '') : '',
    实测数值: '',
    结果判断: '',
    行号: sampleNo,
    备注: '',
  }
}

/**
 * 在明细末尾追加一列(改动就地生效,返回新列的 key)。
 * @param {object} head 单据表头(含 detail.items)
 * @param {{label:string,group?:string,standard?:string}} spec
 * @returns {{key:string,label:string,group:string,standard:string,rows:number}}
 */
export function addColumn(head, spec = {}) {
  const items = ensureItems(head)
  const cols = columnsOf(items)
  const label = String(spec.label || '').trim() || nextColumnLabel(cols)
  const col = {
    key: nextColumnKey(cols, label),
    label,
    group: GROUP_ORDER.includes(spec.group) ? spec.group : GROUP_ORDER[GROUP_ORDER.length - 1],
    standard: String(spec.standard || ''),
  }
  const maxNo = items.reduce((m, r) => Math.max(m, Number(r?.['行号']) || 0), 0)
  const rows = rowsForColumn(col, maxNo)
  items.push(...rows)
  return { ...col, rows: rows.length }
}

/**
 * 删除一整列(连同它的标准行与 8 个样品行),返回删掉的行数。
 * 按「检验列」键删 —— 列名改过也不影响(改名不动 key)。
 * @param {object} head
 * @param {string} key
 */
export function removeColumn(head, key) {
  const items = head?.detail?.items
  if (!Array.isArray(items)) return 0
  const k = String(key || '')
  const before = items.length
  for (let i = items.length - 1; i >= 0; i--) {
    if (String(items[i]?.['检验列'] || items[i]?.['检验项目'] || '') === k) items.splice(i, 1)
  }
  return before - items.length
}

/**
 * 改列(列名/分组/标准):**明细里该列的所有行一起改**,标准行只改「标准」。
 * key 一律不动(改 key 等于换列,历史数据会丢)。
 * @param {object} head
 * @param {string} key
 * @param {{label?:string,group?:string,standard?:string}} patch
 */
export function updateColumn(head, key, patch = {}) {
  const items = head?.detail?.items
  if (!Array.isArray(items)) return 0
  const k = String(key || '')
  let n = 0
  for (const r of items) {
    if (!r || String(r['检验列'] || r['检验项目'] || '') !== k) continue
    if (patch.label !== undefined) r['检验项目'] = String(patch.label)
    if (patch.group !== undefined) r['项目分组'] = String(patch.group)
    if (patch.standard !== undefined && String(r['行类型']) === ROW_STANDARD) r['标准'] = String(patch.standard)
    n++
  }
  return n
}

/** 这一列填过东西没有(删列要不要弹确认看它) */
export function columnHasContent(items, key) {
  const k = String(key || '')
  return (items || []).some((r) => r
    && String(r['检验列'] || r['检验项目'] || '') === k
    && (String(r['实测数值'] ?? '').trim() || String(r['结果判断'] ?? '').trim()))
}

/**
 * 补一列缺的样品行(**已存在的不动**;老单/手工删过行时用)。
 * @param {Array<object>} items 明细行(就地改)
 * @param {{key:string,label:string,group:string,standard?:string}} col
 * @returns {number} 补了几行
 */
export function ensureColumnRows(items, col) {
  const has = new Set((items || [])
    .filter((r) => String(r?.['检验列'] || r?.['检验项目'] || '') === col.key
      && String(r?.['行类型']) === ROW_SAMPLE)
    .map((r) => String(r?.['样品序号'])))
  let n = 0
  for (let i = 1; i <= SAMPLE_COUNT; i++) {
    if (has.has(`${i}#`)) continue
    const row = rowOf(ROW_SAMPLE, `${i}#`, i, col)
    row['行号'] = items.reduce((m, r) => Math.max(m, Number(r?.['行号']) || 0), 0) + 1
    items.push(row)
    n++
  }
  return n
}

/**
 * 把「取成型工艺清单」取回的列**合并**进现有明细 —— 用户口径(2026-10-16 第三轮):
 *   「让当前取成型工艺清单的按钮实现的时候能够带入当前其对应列内填写的数据内容」。
 *
 * 规则(以**列**为单位,列身份 = 检验列 key —— 与后端 {@code FirstInspItems} 的 key 同一套):
 *   · 已有同名列 ⇒ **只刷新标准**(工艺清单改版要能带过来),列名/分组/已录数据(实测数值、结果判断、备注)
 *     一律**保留** —— 品质已经量过的数不会被带入动作抹掉;
 *   · 没有的列   ⇒ 整列新增(1 行标准 + 8 行样品);
 *   · 已有列缺的样品行(手删过/老单)⇒ 补齐,已有的数据行不重复、不覆盖;
 *   · 一律**不删列**。
 *
 * @param {object} head 单据表头(含 detail.items)
 * @param {Array<object>} fetched 后端取回的**长表行**(行类型/样品序号/检验列/检验项目/项目分组/标准…)
 * @returns {{added:number, updated:number, kept:number, total:number}} 新增列数 / 刷新列数 / 保留的已填**数据格**数 / 取回列数
 */
export function mergeFetchedColumns(head, fetched) {
  const items = ensureItems(head)
  const cols = columnsOf(fetched || [])
  const existing = new Set(columnsOf(items).map((c) => c.key))
  let added = 0
  let updated = 0
  for (const c of cols) {
    if (existing.has(c.key)) {
      for (const r of items) {
        if (String(r?.['检验列'] || r?.['检验项目'] || '') !== c.key) continue
        if (String(r?.['行类型']) === ROW_STANDARD && String(c.standard || '').trim()) r['标准'] = String(c.standard)
      }
      ensureColumnRows(items, c)
      updated++
    } else {
      const maxNo = items.reduce((m, r) => Math.max(m, Number(r?.['行号']) || 0), 0)
      items.push(...rowsForColumn(c, maxNo))
      existing.add(c.key)
      added++
    }
  }
  // 保留下来的**已填数据格**数(实测数值 / 结果判断 各算一格,与提示话术里的「格」对齐)
  let kept = 0
  for (const r of items) {
    if (String(r?.['行类型']) !== ROW_SAMPLE) continue
    if (String(r?.['实测数值'] ?? '').trim()) kept++
    if (String(r?.['结果判断'] ?? '').trim()) kept++
  }
  return { added, updated, kept, total: cols.length }
}

/** 取(必要时创建)明细数组 */
export function ensureItems(head) {
  const d = head.detail || (head.detail = {})
  if (!Array.isArray(d.items)) d.items = []
  return d.items
}
