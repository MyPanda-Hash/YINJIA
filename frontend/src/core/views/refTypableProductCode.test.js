/**
 * refTypableProductCode.test.js —— G12/G13「炭棒编号可手填 + 与产品信息表绑定」守卫(2026-12-04)
 *
 * 用户口径：「给烧结工艺清单的两个单据加上可以自己写炭棒编码进行信息填写」；
 *          「产品信息表没有对应的炭棒编码 → 只能保存为草稿，不能提交审批」；
 *          「一个产品的产品编码是固定的，产品里面也有一个固定的炭棒编码就是这个单据要填写的」。
 *
 * 三处必须同时成立，缺一条就等于没做：① 配置 refTypable；② 渲染走输入框+放大镜；③ 提交审批按产品信息表校验。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { recordSheetConfigs } from './recordSheetConfigs.js'

const vue = readFileSync(fileURLToPath(new URL('./RecordSheetPanels.vue', import.meta.url)), 'utf8')
const svc = readFileSync(
  fileURLToPath(new URL('../../../../backend/src/main/java/com/yinjia/mes/service/ButtonService.java', import.meta.url)),
  'utf8',
)

function cellsOf(panel, key) {
  const hits = []
  for (const sec of recordSheetConfigs[panel].sections || []) {
    for (const row of sec.rows || []) {
      for (const c of row.grid || []) if (c.key === key) hits.push(c)
    }
  }
  return hits
}

test('① 配置：两张工艺清单的产品编号格都可手填(refTypable)', () => {
  for (const panel of ['RD_MOLD_PROC', 'RD_X_SINTER']) {
    const hits = cellsOf(panel, '产品编号')
    assert.ok(hits.length >= 1, panel + ' 找不到 产品编号 格')
    assert.ok(hits.some((c) => c.refTypable === true), panel + '.产品编号 必须 refTypable:true（纸面标签是炭棒编号）')
  }
  // 反向守卫：全表扫描——refTypable 只该出现在这两张单的产品编号格上，
  //   别的参照字段（客户名称/文档编号等）一律不能被顺手打开手填。
  const flagged = []
  for (const [panel, cfg] of Object.entries(recordSheetConfigs)) {
    for (const sec of cfg.sections || []) {
      for (const row of sec.rows || []) {
        for (const c of row.grid || []) if (c.refTypable) flagged.push(panel + '.' + c.key)
      }
    }
  }
  assert.deepEqual(flagged.sort(), ['RD_MOLD_PROC.产品编号', 'RD_X_SINTER.产品编号'],
    'refTypable 只允许出现在这两张单的产品编号格：' + flagged.join(', '))
})

test('② 渲染：refTypable 走输入框 + 放大镜，纯参照格降级为 v-else-if', () => {
  assert.ok(vue.includes('isRefKey(c.key) && c.refTypable'), '缺 refTypable 分支判定')
  const at = vue.indexOf('c.refTypable')
  const seg = vue.slice(at, at + 1500)
  assert.ok(seg.includes('<el-input'), '可手填格要是输入框')
  assert.ok(seg.includes('head[c.key]'), '输入框要绑 head')
  assert.ok(seg.includes('openProdRef(c.key)'), '放大镜仍要能开参照')
  assert.ok(vue.includes('v-else-if="editable && isRefKey(c.key)" class="rs-ref-ctl"'), '原参照分支必须改成 v-else-if')
  assert.ok(vue.includes('.rs-ref-edit {'), '缺 .rs-ref-edit 样式')
})

test('③ 后端：提交审批按产品信息表校验，存草稿不拦', () => {
  assert.ok(
    svc.includes('private void assertProductInfoBound(PanelRegistry.PanelDef def, String no)'),
    '缺 assertProductInfoBound',
  )
  assert.ok(svc.includes('assertProductInfoBound(def, no);'), '提交审批内核没调用闸门')
  assert.ok(
    svc.includes('CARBON_CODE_PANELS = Set.of("RD_MOLD_PROC", "RD_X_SINTER")'),
    '闸门必须只作用于两张工艺清单',
  )
  const saveAt = svc.indexOf('private Map<String, Object> saveDoc(')
  assert.ok(saveAt > 0, '找不到 saveDoc')
  assert.ok(!svc.slice(saveAt, saveAt + 6000).includes('assertProductInfoBound'), '存草稿不能被这道闸门拦住')
  assert.ok(svc.includes('(?i)-tb$'), '编号比对要还原 -tb 后缀')
  assert.ok(svc.includes('只能保存为草稿'), '提示语必须说明只能存草稿')
  assert.ok(svc.includes('产品信息表补录'), '提示语要告诉用户去产品信息表补录')
})
