/**
 * audit.mjs — 研发(RD_*)纸面数据键 ↔ 活库 yj_field(label + place) 对齐审计(2026-12-22)
 * 检查「纸面能填、保存被 labelsToCols 静默丢弃 / 读取不取」的同类问题。
 * 用法: node tools/archive/_rd-save-audit-20261222/audit.mjs <prod.tsv> <test.tsv>
 */
import { readFileSync } from 'node:fs'
const ROOT = 'D:/YINJIA-main/frontend/src/core/views/'
const [prodTsv, testTsv] = process.argv.slice(2)

function loadFields(path) {
  const map = new Map() // panel -> rows
  for (const line of readFileSync(path, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    if (!line.trim()) continue
    const [panel, place, col, label, required, hidden, visible] = line.split('\t')
    if (!map.has(panel)) map.set(panel, [])
    map.get(panel).push({ place, col, label, required: required === '1', hidden: hidden === '1', visible: visible !== '0' })
  }
  return map
}
const prod = loadFields(prodTsv)
const test = loadFields(testTsv)

const rec = (await import('file:///' + ROOT + 'recordSheetConfigs.js')).recordSheetConfigs
const docMod = await import('file:///' + ROOT + 'docSheetConfigs.js')
const doc = {
  RD_APPROVAL: docMod.approvalSheetCfg,
  RD_PLAN: docMod.planSheetCfg,
  RD_SAMPLE_EXT: docMod.sampleExtSheetCfg,
  RD_SAMPLE_ND: docMod.sampleNdSheetCfg,
  RD_SAMPLE_INT: docMod.sampleIntSheetCfg,
}
const { recordBasicRows } = await import('file:///D:/YINJIA-main/frontend/src/core/sheet/recordBasics.js')
const NON_FIELD_KEYS = new Set(['表区', '检验类别', '检验子项'])

const wanted = new Map() // panel -> Map(key -> {src, place})
function add(panel, key, src, place) {
  if (!key || NON_FIELD_KEYS.has(key)) return
  if (!wanted.has(panel)) wanted.set(panel, new Map())
  const m = wanted.get(panel)
  if (!m.has(key)) m.set(key, { src, place })
}

function walkKeys(obj, out = [], path = '') {
  if (Array.isArray(obj)) { obj.forEach((v, i) => walkKeys(v, out, path + '[' + i + ']')); return out }
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      if ((k === 'key' || k === 'field' || k === 'titleFromKey' || k === 'valueKey') && typeof v === 'string') out.push([v, path + '.' + k])
      walkKeys(v, out, path + '.' + k)
    }
  }
  return out
}
function placeOfPath(path) {
  if (/\.(dataTables|variants)\b/.test(path)) return 'detail'
  // 样品单(RD_SAMPLE_*):DocSheet 的 grid.cols = 表体行(detail,一行一个样品),不是抬头
  if (/\.grid\.cols\b/.test(path)) return 'detail'
  return 'header'
}

for (const [panel, cfg] of Object.entries(rec)) {
  for (const [key, path] of walkKeys(cfg)) {
    // 只读派生/跨面板引用映射,不是本面板 yj_field 字段
    if (/\.(tailTables|ledger)\b/.test(path)) continue
    if (/\.(prodPick|autoFillSpec|autoFill)\b/.test(path)) continue
    add(panel, key, 'config' + path, placeOfPath(path))
  }
}
for (const [panel, cfg] of Object.entries(doc)) {
  for (const [key, path] of walkKeys(cfg)) add(panel, key, 'config' + path, placeOfPath(path))
}

// 功能性滤效 DataRecordSheet.vue 硬编码键
{
  const s = readFileSync(ROOT + 'DataRecordSheet.vue', 'utf8')
  for (const m of s.matchAll(/head\['([^']+)'\]/g)) add('RD_FILTER_EFF', m[1], 'DataRecordSheet head', 'header')
  for (const m of s.matchAll(/row\['([^']+)'\]/g)) add('RD_FILTER_EFF', m[1], 'DataRecordSheet row', 'detail')
  for (const m of s.matchAll(/(?:dtHidden|dtLabel)\('([^']+)'/g)) add('RD_FILTER_EFF', m[1], 'DataRecordSheet dt', 'detail')
  for (const m of s.matchAll(/combo\(row,\s*'([^']+)',\s*'([^']+)'\)/g)) {
    add('RD_FILTER_EFF', m[1], 'DataRecordSheet combo', 'detail')
    add('RD_FILTER_EFF', m[2], 'DataRecordSheet combo', 'detail')
  }
  for (const m of s.matchAll(/row\[`([^`$]+)\$\{n\}`\]|dtHidden\(`([^`$]+)\$\{n\}`\)|dtLabel\(`([^`$]+)\$\{n\}`/g)) {
    const prefix = m[1] || m[2] || m[3]
    if (prefix) for (let n = 1; n <= 6; n++) add('RD_FILTER_EFF', prefix + n, 'DataRecordSheet sample', 'detail')
  }
}

// RecordBasicInfo 1.基本信息(8 张数据记录表)
for (const panel of Object.keys(rec)) {
  const rows = recordBasicRows(panel)
  if (!rows.length) continue
  for (const r of rows) {
    if (r.sample) { for (let n = 2; n <= 6; n++) add(panel, r.key + n, 'recordBasics sample', 'header') }
    else add(panel, r.key, 'recordBasics', 'header')
  }
}

function audit(dbName, db, includeMissing) {
  let problems = 0
  for (const [panel, keys] of [...wanted.entries()].sort()) {
    const rows = db.get(panel)
    if (!rows) { if (includeMissing) { console.log(`[MISSING-PANEL] ${dbName} ${panel}`); problems++ } continue }
    for (const [key, meta] of keys) {
      const hits = rows.filter(r => r.label === key)
      if (!hits.length) {
        console.log(`[NO-FIELD] ${dbName} ${panel} ${meta.place} key=${JSON.stringify(key)} (${meta.src})`)
        problems++
        continue
      }
      if (!hits.some(r => String(r.place || '').includes(meta.place))) {
        console.log(`[PLACE] ${dbName} ${panel} expected ${meta.place} key=${JSON.stringify(key)} actual=[${hits.map(r => r.place + ':' + r.col).join(',')}] (${meta.src})`)
        problems++
      }
    }
  }
  console.log(`${dbName}: 面板 ${wanted.size} / 键 ${[...wanted.values()].reduce((a, m) => a + m.size, 0)} / 问题 ${problems}`)
  return problems
}
const p = audit('PROD', prod, true)
audit('TEST', test, true)
console.log('PROD problems:', p)
