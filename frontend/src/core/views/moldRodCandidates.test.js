import test from 'node:test'
import assert from 'node:assert/strict'
import { moldRodCandidates } from './prodPickCarry.js'

const product = { 产品编号: 'B-46-22-3', 产品名称: '样品', 炭棒外径: '34' }
const candidates = (...codes) => moldRodCandidates([{ ...product,
  detail: { items: codes.map(物料编号 => ({ 物料编号 })) } }])

test('只读当前产品 BOM，保留实际编号、名称和尺寸', () => {
  const [row] = candidates('滤芯', ' B-46-22tb ')
  assert.equal(row.炭棒编号, 'B-46-22tb')
  for (const key in product) assert.equal(row[key], product[key])
})
test('缺明细或没有 TB 结尾的编号时不生成编号', () => {
  assert.equal(candidates('', 'TB', 'TB-22', 'A-TB-X')[0].炭棒编号, '')
  assert.equal(moldRodCandidates([{ ...product, 炭棒编号: '旧值' }])[0].炭棒编号, '')
})
test('不同炭棒分别可选，相同编号忽略大小写去重', () => {
  assert.deepEqual(candidates('A**TB', 'A**tb', 'B-tb').map(r => r.炭棒编号), ['A**TB', 'B-tb'])
})
