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
import { orderedSheetRows, numberSheetRows } from './sheetRowOrder.js'
import { readFileSync } from 'node:fs'
import { ref } from 'vue'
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
    '除铅性能测试(PH8.5&6.5)·除铅寿命',
    '重量·出货重量',                              // ← 紧跟勾选顺序落在「除铅」下面(而不是飞到第 0 行)
  ])
  assert.equal(info.filled, 1, '第 1 项填进那个空白行')
  assert.equal(info.insertedAt, 6, '第 2 项顺接在被填上的空白行之后(按勾选顺序)')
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
  // 两行空白(1、2)被前两项填掉,第 3 项**顺接在最后一行被填的行之后**(按勾选顺序往下排)
  assert.deepEqual(labels(arr), [
    '尺寸·A',
    '重量·出货重量',
    '除铅性能测试(PH8.5&6.5)·除铅寿命',
    '强度·跌落强度',
    '重量·炭棒重量',
  ])
  assert.equal(info.filled, 2)
  assert.equal(info.insertedAt, 3)
})

/**
 * 用户报障 2026-12-14(规格书「检验项目及标准」页):
 *   「我先选的初始黑水测试,后选的浸泡黑水及颗粒物,结果颗粒物这个跑上面了,不应该是按勾选顺序吗?」
 * 场景 = 落点定在**表格最后那唯一一行空白**,一次勾两项 ⇒ 第 1 项填进空白行,第 2 项被插到锚点**之前**
 * (锚点就是刚填上的那一行)⇒ 勾选顺序颠倒。判据:插入位必须顺接在**最后一个被填的行之后**。
 */
test('用户报障(2026-12-14):先勾「初始黑水测试」、后勾「浸泡黑水及颗粒物」⇒ 顺序不许颠倒', () => {
  const 项目 = (g) => ({ 表区: '检验要求', 检验项目: g, 检验子项: '', 检验要求: 'x' })
  const arr = [
    项目('外观'),
    项目('尺寸'),
    项目('重量'),
    项目('强度测试'),
    项目('初始流速及压降测试'),
    { 表区: '检验要求', 检验项目: '', 检验子项: '', 检验要求: '' },   // 落点:唯一一行空白
  ]
  const info = placePickedRows(arr, arr.slice(), 5, [
    picked('*黑水及颗粒物测试', '初始黑水测试', '初始：第一杯500ml，轻微黑水/白水，浊度≤20NTU'),
    picked('*黑水及颗粒物测试', '浸泡黑水及颗粒物', '浸泡4H：无肉眼可见黑水，浊度≤3NTU，颗粒物≤4颗'),
  ])
  assert.deepEqual(labels(arr).slice(4), [
    '初始流速及压降测试',
    '*黑水及颗粒物测试·初始黑水测试',      // 先勾的在上
    '*黑水及颗粒物测试·浸泡黑水及颗粒物',  // 后勾的在下
  ])
  assert.equal(info.filled, 1)
  assert.equal(info.insertedAt, 6)
})

test('空白行判据:只有三格全空才算空行(有要求也不算)', () => {
  assert.equal(isBlankSheetRow({}), true)
  assert.equal(isBlankSheetRow({ 检验项目: ' ', 检验子项: '', 检验要求: '' }), true)
  assert.equal(isBlankSheetRow({ 检验项目: '', 检验子项: 'x' }), false)
  assert.equal(isBlankSheetRow({ 检验要求: '外径' }), false)
})

test('规格书插行后直接勾选两条重量，删除后重插仍在原处，提交明细顺序和纸面一致', () => {
  const vue = readFileSync(new URL('../views/RecordSheetPanels.vue', import.meta.url), 'utf8')
  const group = vue.slice(vue.indexOf('<tr v-for="r in designGroupRows(dt)"'))
  assert.match(group.slice(0, group.indexOf('</tr>')), /class="rs-td-op" @click\.stop>/,
    '＋和×不能冒泡触发旧行的选中事件')
  // 在 Vue 响应式数组上运行组件的增删、勾选和分组函数，检验新增行的原始对象和代理能正确匹配。
  const methods = vue.match(/^function (?:rowsOf|subBatchFull|applySubBatch|addRow|removeRow|placeLibRows|designGroupRows)\([^]*?^}/gm)
  const sheet = new Function('items', 'ref', 'placePickedRows', 'orderedSheetRows', 'numberSheetRows', `
    const cfg = ref({}), groupBy = ref(null), libInsertRow = ref(null)
    const touch = () => items.value, emit = () => {}
    ${methods.join('\n')}
    return { addRow, removeRow, placeLibRows, designGroupRows }
  `)
  const dt = { filterKey: '表区', filterVal: '检验要求', design: { groupCol: true } }
  const items = ref([尺寸('外径'), { 表区: '修订记录' }, 尺寸('长度'), { 表区: '检验要求', 检验项目: '强度' }])
  const { addRow, removeRow, placeLibRows, designGroupRows } = sheet(items, ref, placePickedRows, orderedSheetRows, numberSheetRows)
  const picked = ['表观-重量·炭棒干重', '表观-重量·出货重量']
  const insert = () => {
    placeLibRows(items.value, dt, picked.map(检验项目 => ({ 表区: '检验要求', 检验项目 })))
    assert.deepEqual(items.value.map(r => r.检验项目), ['尺寸', undefined, '尺寸', ...picked, '强度'])
    assert.deepEqual(designGroupRows(dt).map(r => r.seq), [1, 1, 2, 2, 3])
  }
  addRow(dt, items.value[2])
  insert()
  removeRow(items.value[3], dt)
  removeRow(items.value[3], dt)
  insert()
})

/** 源码级回归:落位算法只许有一份(页面接线到本模块,不许再抄一遍) */
test('页面接线:RecordSheetPanels 调用 placePickedRows,且不再有 Math.max(0, arr.indexOf) 那行', () => {
  const vue = readFileSync(new URL('../views/RecordSheetPanels.vue', import.meta.url), 'utf8')
  assert.match(vue, /from '@\/core\/panel\/libPlacement'/)
  assert.match(vue, /placePickedRows\(/)
  assert.doesNotMatch(vue, /Math\.max\(0,\s*arr\.indexOf/, '把 indexOf 的 -1 夹成 0 就是表头飞行的根因')
})
