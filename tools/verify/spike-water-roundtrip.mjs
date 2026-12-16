// SpikeWaterRollbackTest 调用实际模板逻辑。仅接收列名及测试模板 JSON。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { baseTemplateCols, layoutContent, spikeWaterColumnKey, validateTemplate } from '../../frontend/src/core/panel/spikeWaterTemplate.js'
import { parseLayout } from '../../frontend/src/core/panel/spikeWaterLayout.js'
import { templateDetailFields } from '../../frontend/src/business/labMobile.js'

const { fields, content, mode } = JSON.parse(readFileSync(0, 'utf8'))
const pool = fields.map(label => ({ label }))
const cols = content ? parseLayout(content).cols : baseTemplateCols(pool)
if (mode === 'add') {
  assert.equal(cols.length, 6)
  cols.push({ key: spikeWaterColumnKey('40%', fields), label: '40%', pending: true, w: 90 })
} else if (mode === 'update') {
  // 原先已有的“配置用水”改显示名；原动态列保留并更名，不能覆盖旧值。
  cols.at(-1).label = '复测值'
  cols.find(c => c.key === '配置用水').label = '40%'
} else {
  assert.equal(parseLayout(content).ok, true)
  assert.equal(cols.filter(c => c.label === '40%').length, 1)
  assert.equal(cols.length, 7)
}
assert.deepEqual(validateTemplate(cols, pool).errors, [])
const key = cols.find(c => c.label === '40%').key
assert.equal(templateDetailFields(cols).find(f => f.dataName === key).name, '40%')
process.stdout.write(JSON.stringify({ key, content: layoutContent(cols) }))
