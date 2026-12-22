import test from 'node:test'
import assert from 'node:assert/strict'
import { withMixBomLabels } from './mixBomLabels.js'

test('混料清单表头显示双向误差，保留原数据键、默认值和角色权限', () => {
  const old = { dataName: '超额数量%', displayName: 'Excess Quantity (%)', readonly: true }
  const defaults = { '超额数量%': '3' }
  const config = { metadata: { headDefaults: defaults }, dataSchema: { fields: [old, { dataName: '单据编号' }] } }
  const result = withMixBomLabels('MIX_BOM', config)
  const [tolerance, other] = result.dataSchema.fields
  assert.deepEqual(tolerance, { ...old, displayName: '允许投料误差(±%)' })
  assert.equal(result.metadata.headDefaults[tolerance.dataName], '3')
  assert.deepEqual(other, { dataName: '单据编号' })
  assert.equal(old.displayName, 'Excess Quantity (%)')
  assert.equal(withMixBomLabels('OTHER', config), config)
})

test('新增和编辑清单使用同一误差标签，历史值和零误差均可回显', () => {
  const meta = [{ code: '超额数量%', name: '超额数量%', dataType: '文本' }]
  for (const value of [undefined, '5', '0']) {
    const form = { '超额数量%': value }
    const result = withMixBomLabels('MIX_BOM', { meta, form })
    const [field] = result.meta
    assert.equal(field.name, '允许投料误差(±%)')
    assert.equal(field.code, '超额数量%')
    assert.equal(result.form[field.code], value)
    assert.equal(result.form, form)
  }
  assert.equal(meta[0].name, '超额数量%')
})
