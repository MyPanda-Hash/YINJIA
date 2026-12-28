import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { applyDocDefaults } from '../panel/docDefaults.js'
import { planCellValue } from './inspectionPlan.js'

const plan = 'RD_INSP_PLAN'
const size = '外径 37.5±0.4mm / 内径 9.5±0.4mm / 长度 152±0.4mm'
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')

test('计划表只去掉规格书尺寸的开头标签，保留公差、单位和自由文本', () => {
  const clean = value => planCellValue(plan, '产品整体尺寸', value)
  for (const prefix of ['', '产品整体尺寸：', ' 产品整体尺寸 : 产品整体尺寸： ']) {
    assert.equal(clean(prefix + size), size)
  }
  assert.equal(clean(null), null)
  assert.equal(clean('核对产品整体尺寸：见图'), '核对产品整体尺寸：见图')
  const src = '产品整体尺寸：' + size
  assert.equal(planCellValue('RD_SPEC_DOC', '整体规格参数', src), src)
  assert.equal(planCellValue(plan, '备注', src), src)
})

test('计划、功能、表观的审核人仅空格补冯敏，保留其他人名', () => {
  for (const code of [plan, 'QC_PROC_INSP', 'QC_ASM_INSP']) {
    const key = code === plan ? '审核人' : '表单审核人'
    for (const isNew of [true, false]) {
      const form = {}
      applyDocDefaults(code, form, {}, { isNew })
      assert.equal(form[key], '冯敏')
      form[key] = '李四'
      applyDocDefaults(code, form, {}, { isNew })
      assert.equal(form[key], '李四')
    }
  }
  assert.equal(planCellValue(plan, '审核人', '  '), '冯敏')
  assert.equal(planCellValue(plan, '审核人', '李四'), '李四')
  assert.equal(planCellValue('RD_ASM_PROC', '审核人', ''), '')
})

test('纸面只读、编辑及规格书带入都经过相同格式化，保存保留计划表审核人，查询按账号取姓名', () => {
  const sheet = read('../views/RecordSheetPanels.vue')
  assert.ok(sheet.includes("key === '产品整体尺寸' ? planCellValue(props.panelCode, key, value) : value"))
  assert.ok(sheet.includes('planCellValue(panel, key, head[key])'))
  assert.ok(sheet.includes('planCellValue(props.panelCode, m.to, payload[m.from])'))
  const service = '../../../../backend/src/main/java/com/yinjia/mes/service/'
  assert.ok(read(service + 'ButtonService.java').includes('if (!"RD_INSP_PLAN".equals(def.code())) body.remove("审核人")'))
  const query = read(service + 'QueryService.java')
  assert.ok(query.includes('planReviewerNames.computeIfAbsent(reviewer, this::realNameOf)'))
})
