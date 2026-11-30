/**
 * 销售出库单「业务类型」映射回归钉子(2026-11-29)
 *
 * 首轮历史回灌 5,644 张里失败 5,243 张:2025 年老单据的 `trans_type` 不是 '2'(部分为空),
 * 映射返回 null ⇒ 撞 `bd_sale_out.业务类型` NOT NULL。这里钉住:
 *   ① 未知/空 trans_type 必须写**空串**(与库内既有 417 行同口径),不能写 null;
 *   ② '2' 仍是「普通销售」;
 *   ③ mapHead 必须用**物理列名**「业务类型」——面板 label「出库类别」会被 keepKnownCols 丢弃。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { DOCS } from './sync-core.mjs'

const saleOut = DOCS.find((d) => d.code === 'SALE_OUT')

test('SALE_OUT 已注册,mapHead 用物理列名「业务类型」', () => {
  assert.ok(saleOut, 'DOCS 里缺 SALE_OUT')
  const head = saleOut.mapHead({ bill_no: 'XSCK-1', trans_type: '2' })
  assert.equal(head.业务类型, '普通销售', "trans_type='2' → 普通销售")
  assert.equal(head['出库类别'], undefined, '不能再用面板 label「出库类别」(会被物理列白名单丢掉)')
})

test('历史单 trans_type 为空/未知 ⇒ 业务类型写空串,不是 null(NOT NULL 列)', () => {
  for (const v of [undefined, null, '', '1', '9', '销售出库']) {
    const head = saleOut.mapHead({ bill_no: 'XSCK-2', trans_type: v })
    assert.equal(head.业务类型, '', `trans_type=${JSON.stringify(v)} 必须写空串`)
  }
})
