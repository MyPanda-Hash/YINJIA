/**
 * 护栏:「从标准库勾选」的行落位(placePickedRows)。
 *
 * 来源缺陷(2026-12-10 用户截图):规格书「检验项目及标准」页,落点定在序号 3 的**空白行**,
 * 一次勾两项(除铅性能测试 + 重量·出货重量)⇒ 第二个勾选项飞到表格最上面(序号 1),
 * 「重量」被劈成两个组(序号 1 与序号 3)。
 * 根因 = 填空行时替换了元素对象 + 插入位把 indexOf 的 -1 夹成 0(见 libPlacement.js 头注释)。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { placePickedRows, isBlankSheetRow } from './libPlacement.js'

const 尺寸 = (sub) => ({ 表区: '检验要求', 检验项目: '尺寸', 检验子项: sub, 检验要求: '' })
const 重量 = (sub, req = '') => ({ 表区: '检验要求', 检验项目: '重量', 检验子项: sub, 检验要求: req })

/** 第一张图:尺寸(4 行) + 重量(炭棒重量) + 一整行空白(序号 3) */
function sheetOf() {
  return [
    尺寸('*整体尺寸（复合内外PP棉、打端盖）'),
    尺寸('整体尺寸（内外PP棉、打端盖）'),
    尺寸('整体尺寸（内外PP棉、打端盖）'),
    尺寸('*整体尺寸（复合内外PP棉、打端盖）'),
    重量('炭棒重量', '47.5-49.2g'),
    { 表区: '检验要求', 检验项目: '', 检验子项: '', 检验要求: '' },
  ]
}
/** 勾选出来的行(与 confirmLib 的 grouped 分支同形) */
const picked = (g, s, req = '') => ({ 表区: '检验要求', 检验项目: g, 检验子项: s, 检验要求: req })
const labels = (arr) => arr.map((r) => (r['检验项目'] || '空行') + (r['检验子项'] ? '·' + r['检验子项'] : ''))

test('回归(用户截图):落点=序号 3 的空白行 + 同时勾「除铅」「重量」⇒ 重量留在原组下方,不许飞表头', () => {
  const arr = sheetOf()
  const rows = arr.slice()                       // rowsOf(dt) 的过滤副本:元素引用同一批对象
  const info = placePickedRows(arr, rows, 5, [
    picked('除铅性能测试(PH8.5&6.5)', '除铅寿命', '去除率≥96.7%'),
    picked('重量', '出货重量', '>47g'),
  ])
  assert.deepEqual(labels(arr), [
    '尺寸·*整体尺寸（复合内外PP棉、打端盖）',
    '尺寸·整体尺寸（内外PP棉、打端盖）',
    '尺寸·整体尺寸（内外PP棉、打端盖）',
    '尺寸·*整体尺寸（复合内外PP棉、打端盖）',
    '重量·炭棒重量',
    '重量·出货重量',                              // ← 接在「重量」组下面(而不是跑到第 0 行)
    '除铅性能测试(PH8.5&6.5)·除铅寿命',
  ])
  assert.equal(info.filled, 1, '第 1 项填进那个空白行')
  assert.equal(info.insertedAt, 5, '第 2 项插在落点行之前(锚点 = 原空白行的下标)')
})

test('只勾 1 项:直接把空白行填掉,行数不变、不新增', () => {
  const arr = sheetOf()
  const info = placePickedRows(arr, arr.slice(), 5, [picked('重量', '出货重量', '>47g')])
  assert.equal(arr.length, 6)
  assert.equal(info.filled, 1)
  assert.equal(info.insertedAt, null)
  assert.equal(arr[5]['检验子项'], '出货重量')
})

test('填空行只覆盖勾出来的键:表区/其它已有列不能被抹', () => {
  const arr = sheetOf()
  arr[5]['备注'] = '原备注'
  placePickedRows(arr, arr.slice(), 5, [picked('重量', '出货重量')])
  assert.equal(arr[5]['表区'], '检验要求')
  assert.equal(arr[5]['备注'], '原备注')
})

test('填空行原地改字段:行对象身份不变(凡按引用找行的下游不受影响)', () => {
  const arr = sheetOf()
  const blank = arr[5]
  placePickedRows(arr, arr.slice(), 5, [picked('重量', '出货重量')])
  assert.equal(arr[5], blank, '必须是同一个对象')
})

test('锚点行已不在数组里(被删/被整批替换)⇒ 追加末尾,绝不再塞到表头', () => {
  const arr = sheetOf()
  const rows = arr.slice()
  const ghost = { 检验项目: '重量', 检验子项: '出货重量' }   // rows 里有、arr 里没有
  rows[5] = ghost
  const info = placePickedRows(arr, rows, 5, [picked('除铅性能测试(PH8.5&6.5)', '除铅寿命')])
  assert.equal(info.insertedAt, arr.length - 1, '追加到末尾')
  assert.equal(arr[arr.length - 1]['检验项目'], '除铅性能测试(PH8.5&6.5)')
  assert.equal(arr[0]['检验子项'], '*整体尺寸（复合内外PP棉、打端盖）', '第 0 行不许被顶掉')
})

test('没点过行(at<0)⇒ 追加末尾;越界下标同样按没点过处理', () => {
  for (const at of [-1, 99, Number.NaN, null]) {
    const arr = sheetOf()
    placePickedRows(arr, arr.slice(), at, [picked('重量', '出货重量')])
    assert.equal(arr.length, 7)
    assert.equal(arr[6]['检验子项'], '出货重量', `at=${at} 应追加末尾`)
  }
})

test('多个空白行:从落点往上依次填满,剩余才插到落点前', () => {
  const arr = [
    尺寸('A'),
    { 检验项目: '', 检验子项: '', 检验要求: '' },
    { 检验项目: '', 检验子项: '', 检验要求: '' },
    重量('炭棒重量'),
  ]
  const info = placePickedRows(arr, arr.slice(), 2, [
    picked('重量', '出货重量'),
    picked('除铅性能测试(PH8.5&6.5)', '除铅寿命'),
    picked('强度', '跌落强度'),
  ])
  // 两行空白(1、2)被前两项填掉,第 3 项插到落点(2)之前 —— 即落在「除铅」上面、两行空行之上
  assert.deepEqual(labels(arr), [
    '尺寸·A',
    '重量·出货重量',
    '强度·跌落强度',
    '除铅性能测试(PH8.5&6.5)·除铅寿命',
    '重量·炭棒重量',
  ])
  assert.equal(info.filled, 2)
})

test('空白行判据:只有三格全空才算空行(有要求也不算)', () => {
  assert.equal(isBlankSheetRow({}), true)
  assert.equal(isBlankSheetRow({ 检验项目: ' ', 检验子项: '', 检验要求: '' }), true)
  assert.equal(isBlankSheetRow({ 检验项目: '', 检验子项: 'x' }), false)
  assert.equal(isBlankSheetRow({ 检验要求: '外径' }), false)
})

/** 源码级回归:落位算法只许有一份(页面接线到本模块,不许再抄一遍) */
test('页面接线:RecordSheetPanels 调用 placePickedRows,且不再有 Math.max(0, arr.indexOf) 那行', () => {
  const vue = readFileSync(new URL('../views/RecordSheetPanels.vue', import.meta.url), 'utf8')
  assert.match(vue, /from '@\/core\/panel\/libPlacement'/)
  assert.match(vue, /placePickedRows\(/)
  assert.doesNotMatch(vue, /Math\.max\(0,\s*arr\.indexOf/, '把 indexOf 的 -1 夹成 0 就是表头飞行的根因')
})
