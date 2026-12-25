import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, compileScript, compileTemplate } from 'vue/compiler-sfc'
import { carbonSpecFrom, nominalRodSize } from '../panel/carbonSpec.js'
import { specCarryFrom } from '../mold/recipeSheet.js'
import { actionCaption } from '../panel/actionCaption.js'
import { rodCode, applyPatrolStandard, patrolRow, needsMeasurementReview, mergeMoldHead } from './moldStandards.js'
import { en, ja } from '../../i18n/moldQuality.js'

test('炭棒自动回填的两个入口只取标称尺寸，原始公差不改', () => {
  const source = {炭棒外径:'44.5±0.5',炭棒内径:'Φ20.5 +0.3/-0.2',炭棒长度:'256.5 mm ±1'}
  const expected = {炭棒规格1:'44.5',炭棒规格2:'20.5',炭棒规格3:'256.5'}
  assert.deepEqual(carbonSpecFrom(source), expected)
  assert.deepEqual(specCarryFrom(source, null, {}).patch, expected)
  assert.equal(source.炭棒外径,'44.5±0.5')
  assert.equal(specCarryFrom(source,null,{炭棒规格1:'42'}).patch.炭棒规格1,undefined)
})
test('缺少来源、成品型号、两端范围和非法内容不能借作炭棒规格',()=>{
  for (const size of ['44*20*256','42～44','42-44 mm','/','A-12','40.2.5','0','']) assert.equal(nominalRodSize(size),'')
  assert.deepEqual(carbonSpecFrom({产品规格:'44*20*256',炭棒内径:'?'}),{})
})
test('理论水分保留中文数据键，使用百分数控件',()=>{
  const source = readFileSync(new URL('../views/recordSheetConfigs.js', import.meta.url),'utf8')
  assert.match(source,/label: '理论水分（%）'[^\n]+\n\s*\{ key: '理论水分', type: 'moisture'/)
  for(const dict of [en, ja]) assert.ok(dict['理论水分（%）'].includes('%'))
})
test('首件只在纸面补一个 TB，刷新锁住工艺来源和手填管理信息',()=>{
  for (const code of ['A-1','A-1-tb','A-1-TB-tb']) assert.equal(rodCode(code),'A-1-TB')
  const head={产品编码:'A-1',工艺清单单号:'M1',表单管理人:'甲'}
  assert.equal(mergeMoldHead(head,{工艺清单单号:'M2',规格型号:'新'}),false)
  assert.equal(head.规格型号,undefined)
  assert.ok(mergeMoldHead(head,{工艺清单单号:'M1',规格型号:'1×2×3',产品编码:'A-1-TB',表单管理人:'乙',使用范围:'检验'}))
  assert.deepEqual(head,{产品编码:'A-1',工艺清单单号:'M1',规格型号:'1×2×3',表单管理人:'甲',使用范围:'检验'})
})
test('巡线选择只带标准，录过实测和切换产品须复核，0 属于有效实测',()=>{
  const row=patrolRow({编号1:'A',生产车间:'一车间',长度标准1:'100'},1,'甲','2026-12-14')
  assert.equal(row.巡线时间.slice(0,10),'2026-12-14')
  assert.equal(row.长度实测1,undefined)
  assert.equal(needsMeasurementReview(row,{编号1:'B'}),false)
  row.重量实测1=0
  assert.equal(needsMeasurementReview(row,{编号1:'B'}),true)
  applyPatrolStandard(row,{编号1:'B',重量标准1:'20'})
  assert.equal(row.长度标准1,'')
  assert.equal(row.重量实测1,0)
})
test('仅报工单改变动作显示，审批权限和其他面板不变',()=>{
  assert.equal(actionCaption('WO_REPORT','提交审批'),'提交报工')
  assert.equal(actionCaption('WO_REPORT','审批通过'),'审批通过')
  assert.equal(actionCaption('QC_FIRST_INSP','提交审批'),'提交审批')
})
for (const file of ['./MoldProductPicker.vue','../../views/mobile/MobileMoldQuality.vue']) {
  test(file+' 手机表单和候选模板编译',()=>{
    const source=readFileSync(new URL(file,import.meta.url),'utf8')
    const {descriptor, errors}=parse(source,{filename:file})
    assert.deepEqual(errors,[])
    const bindings=compileScript(descriptor,{id:file}).bindings
    assert.deepEqual(compileTemplate({source:descriptor.template.content,id:file,filename:file,compilerOptions:{bindingMetadata:bindings}}).errors,[])
  })
}
