/**
 * occupiedDocsJump.test.js —— 「双击看占用单据 + 点单号跳转」的接线守卫(2026-12-12)。
 *
 * 现场口径:生单界面要能看到这行被占用多少,双击能看是哪几张单占着,点单号能跳过去。
 * 本文件钉住四件事(任何一条被改坏,界面上都表现为"功能没出来"):
 *
 *   ① 两个生单弹窗都挂 `@cell-dblclick`(漏了 = 双击没反应);
 *   ② 两个生单弹窗都渲染 `OccupiedDocsDialog`(漏了 = 双击后没有弹窗);
 *   ③ 宿主把 `@jump` 接到「关掉自己」—— 跳转后路由换面板,`append-to-body` 的大窗
 *      **不会随组件卸载**,2026-12-12 实测不关就把目标单整个盖住,看着像"没跳";
 *   ④ 跳转用 `?docNo=` 而不是 `?focus=`(`focus` 只在本面板已加载页里按单号找下标,
 *      跨面板定位不到;与 core/views/panelxDocNoJump.test.js 同一口径)。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const read = (p) => readFileSync(join(here, p), 'utf8')

const BATCH = read('../views/BatchSendDialog.vue')
const GEN = read('../views/GenerateLinesDialog.vue')
const OCC = read('./OccupiedDocsDialog.vue')

test('① 两个生单弹窗都挂了 @cell-dblclick', () => {
  // 分批送料是上下两层两张表 ⇒ 两处;统一生单弹窗每张来源单一张表 ⇒ 一处
  assert.equal((BATCH.match(/@cell-dblclick="onRowDblclick"/g) || []).length, 2,
    '分批送料的原行表 + 已打印行表都要挂双击')
  assert.equal((GEN.match(/@cell-dblclick="onRowDblclick"/g) || []).length, 1,
    '统一生单弹窗的明细表要挂双击')
})

test('② 两个生单弹窗都渲染占用单据弹窗,并接上 @jump', () => {
  for (const [name, src] of [['BatchSendDialog', BATCH], ['GenerateLinesDialog', GEN]]) {
    assert.equal((src.match(/<OccupiedDocsDialog /g) || []).length, 1, `${name} 缺占用单据弹窗`)
    assert.match(src, /<OccupiedDocsDialog[^>]*@jump="closeSelf"/,
      `${name} 的 @jump 必须接 closeSelf(否则跳转后大窗盖住目标单)`)
    assert.match(src, /function closeSelf\(\)\s*\{\s*emit\('update:modelValue', false\)/,
      `${name} 的 closeSelf 必须关掉自己`)
  }
})

test('③ 没有占用的行双击不弹空窗', () => {
  for (const [name, src] of [['BatchSendDialog', BATCH], ['GenerateLinesDialog', GEN]]) {
    assert.match(src, /const \w+ = occupiedDocsOf\(row\)\s*\n\s*if \(!\w+\.length\) return/,
      `${name}:双击必须先判「这行有没有占用单据」`)
  }
})

test('④ 跳转用 ?docNo= 不用 ?focus=', () => {
  assert.match(OCC, /router\.push\(\{ path: `\/panelx\/list\/\$\{panel\}`, query: \{ docNo \} \}\)/,
    '占用单据跳转要用 ?docNo=(跨面板定位口径)')
  assert.doesNotMatch(OCC, /query: \{ focus/, '禁止用 ?focus= 跨面板定位')
  assert.match(OCC, /occupiedDocPanel/, '面板要由单号前缀判定,不能写死')
  // 认不出前缀只提示、不跳
  assert.match(OCC, /ElMessage\.warning\(tt\('这张单的单号前缀不认识，无法跳转'\)\)/)
})

test('⑤ 占用数量列:两个弹窗都有,且值走 occupiedQtyText(0 显示「-」)', () => {
  for (const [name, src] of [['BatchSendDialog', BATCH], ['GenerateLinesDialog', GEN]]) {
    assert.match(src, /:label="tt\('占用数量'\)"/, `${name} 缺「占用数量」列`)
    assert.match(src, /occupiedQtyText\(row\)/, `${name} 的占用数量要按 occupiedQtyText 显示`)
  }
})
