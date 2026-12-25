import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import { importSubstitutes, materialFilter, productCodes, productScope, scopeText } from './substituteRules.js'
import { filterRefRows } from '../ref/filterRefRows.js'

const label = scope => scopeText(scope.可替代产品, scope.不可替代产品, s => s)
const material = id => ({ 存货编码: 'YJ-ZX-' + id, 存货名称: '物料' + id, id: '库存档案主键' })
function fixture() {
  const target = { 原物料编号: 'YJ-ZX-001', 原物料名: 'M4-D胶粉', 备注: '原备注', 是否启用替代规则: true }
  const retained = { id: 6, 原物料编号: 'YJ-ZX-009', 替代物料编号: 'YJ-ZX-002' }
  return { target, rows: [target, retained], selected: ['002','007','008','005'].map(material),
    blank: () => ({ 备注: '' }), canAdd: true, scope: productScope(['B-07-25', 'B-07-26']) }
}

test('新规则默认全部，排除多个编号后只保存编码，关闭恢复全部', () => {
  assert.equal(label({}), '全部产品')
  assert.deepEqual(productCodes(' a，b、a;;A\n c '), ['a','b','c'])
  const scope = productScope([' B-25 ', 'B-26', 'b-25'])
  assert.deepEqual(scope, { 可替代产品: '', 不可替代产品: 'B-25,B-26' })
  assert.equal(label(scope), '除 B-25、B-26 以外的全部产品')
  assert.equal(label(productScope([])), '全部产品')
})

test('四条规则各有独立范围，首行保留原 id，新增行不带入其他表的 id', () => {
  const args = fixture()
  const { rows, target } = args
  Object.assign(target, { id: 12, 替代物料编号: 'YJ-ZX-002' })
  importSubstitutes(args)
  assert.equal(rows.length, 5)
  assert.equal(rows[0], target)
  assert.deepEqual(rows.map(r=>r.id), [12,undefined,undefined,undefined,6])
  assert.deepEqual(rows.slice(0,4).map(r=>r.替代物料编号),args.selected.map(r=>r.存货编码))
  assert.deepEqual(rows.slice(0,4).map(r=>r.替代物料名),args.selected.map(r=>r.存货名称))
  for (const row of rows.slice(0,4)) {
    assert.equal(row.原物料编号, target.原物料编号)
    assert.equal(row.原物料名, target.原物料名)
    assert.equal(row.是否启用替代规则, true)
    assert.equal(label(row),'除 B-07-25、B-07-26 以外的全部产品')
  }
  Object.assign(rows[1], productScope([]))
  assert.equal(label(rows[1]), '全部产品')
  assert.equal(rows[0].不可替代产品, 'B-07-25,B-07-26')
  assert.equal(rows[0].备注, '原备注')
  assert.equal(rows[1].备注, '')
})

test('无权限、重复组合、自替代及明细已移除时整批不落行', () => {
  for (const arrange of [
    a => { a.canAdd = false },
    a => { a.rows.push({ 原物料编号: a.target.原物料编号, 替代物料编号: 'yj-zx-008' }) },
    a => { a.selected.push(material('001')) },
    a => { a.selected.push(material('002')) },
    a => { a.target.原物料编号 = '' },
    a => { a.rows.shift() },
  ]) {
    const args = fixture()
    arrange(args)
    const before = structuredClone(args.rows)
    assert.throws(()=>importSubstitutes(args))
    assert.deepEqual(args.rows,before)
  }
  const { target, rows } = fixture()
  assert.equal(materialFilter(target, rows)('P**TB'),false)
})

test('原有指定产品限制不会被选料或改备注静默清掉', () => {
  const args = fixture()
  args.scope = { 可替代产品: 'P1,P2', 不可替代产品: 'p2' }
  importSubstitutes(args)
  assert.equal(label(args.target), '仅限 P1（原规则）')
  assert.equal(args.rows[1].可替代产品, 'P1,P2')
})

test('原料和不可替代产品参照先筛选再分页，重查和空范围不会混入其他商品', () => {
  const raw = Array.from({ length: 53 }, (_, n) => material(String(n + 1).padStart(3, '0')))
  const rods = ['C-40-17**TB', 'D-55-04*TB', 'A-89-01-tb'].map(存货编码 => ({ 存货编码 }))
  const rows = [{ 存货编码: 'C-40-17' }, ...rods, ...raw]
  const materialScope = { 存货编码: raw.map(row => row.存货编码) }
  const productScope = { 存货编码: rods.map(row => row.存货编码) }
  assert.deepEqual(filterRefRows(rows, materialScope).slice(50), raw.slice(50))
  assert.deepEqual(filterRefRows(rows, productScope), rods)
  assert.deepEqual(filterRefRows(rows.filter(row => row.存货编码.includes('40-17')), materialScope), [])
  assert.deepEqual(filterRefRows(rows, { 存货编码: [] }), [])
  assert.equal(filterRefRows(rows, {}), rows)
  assert.deepEqual(filterRefRows([{ n: 3, a: 'x' }, { n: 3, a: 'y' }], { n: ['3'], a: 'y' }), [{ n: 3, a: 'y' }])
})

test('基础产品和 TB 后缀匹配排除范围，不误伤相似产品和编号中间的 TB', () => {
  const { target, rows } = fixture()
  const selectable = materialFilter(target, rows)
  for (const code of ['C-40-17**TB', 'D-55-04*TB', 'A-89-01-tb', 'P05TB', 'B-01**TB-X']) assert.equal(selectable(code), false)
  assert.equal(selectable('YJ-TB-002'), true)
  assert.equal(label({ 可替代产品: 'C-40-17,C-40-170', 不可替代产品: 'C-40-17**TB' }), '仅限 C-40-170（原规则）')
  assert.equal(label({ 可替代产品: 'C-40-17-TB', 不可替代产品: 'c-40-17' }), '无可用产品')
})

for (const file of ['./SubstituteScope.vue','./SubstitutePicker.vue','../views/RefPickDialog.vue']) {
  test(file + ' 模板编译', () => {
    const { descriptor,errors } = parse(readFileSync(new URL(file, import.meta.url),'utf8'),{filename:file})
    assert.deepEqual(errors,[])
    const bindings=compileScript(descriptor,{id:file}).bindings
    assert.deepEqual(compileTemplate({source:descriptor.template.content,id:file,filename:file,compilerOptions:{bindingMetadata:bindings}}).errors,[])
  })
}
