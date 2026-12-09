/**
 * prodDocStatusJump.test.js —— 产品文件列表(RD_PROD_DOCLIST)「点状态跳单据」的深链口径
 *
 * 【2026-12-09 用户报障】「点 B-34-04 的规格书，跳过去的不是对应的规格书文档」。
 *   实测（线上）：格子上的单号是对的，但目标页签**已经开着**时（keep-alive 复用，onMounted 不再跑），
 *   切页签那趟 search() 会把 curIdx 归零，而 ?focus= 又已被消费/摘掉 ⇒ 页签停在上一张单
 *   （现场是 C-78-01 的草稿）。页签没开时同一条链接反而正常，所以只在"先看了别的单再回来点"时复现。
 *   修法：改用 ?docNo=（走 applyDocNoQuery 的"按单号打开"，列表按单号过滤，不受页签/分页影响）。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const sheet = readFileSync(new URL('./ProdDocListSheet.vue', import.meta.url), 'utf8')

test('点状态跳转必须用 ?docNo= 深链（不能再用 ?focus=）', () => {
  const fn = sheet.match(/function onStatusClick\([\s\S]*?\n\}/)
  assert.ok(fn, '找不到 onStatusClick')
  assert.match(fn[0], /docNo:\s*no/, '必须带 docNo: no（按单号打开目标单）')
  assert.ok(
    !/[^a-zA-Z_$]focus:\s*no/.test(fn[0]),
    '不能再用 focus: no —— keep-alive 复用的页签上定位会被切页签的 search() 冲掉',
  )
})
