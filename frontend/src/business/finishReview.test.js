import test from 'node:test'
import assert from 'node:assert/strict'
import { canReverseFinish } from '../core/auth/panelAccess.js'
import en from '../i18n/locales/en.js'
import ja from '../i18n/locales/ja.js'

test('分仓撤销只看分仓面板权限，删除入库单的权限不外溢', () => {
  const user = { visiblePanels: ['FINISH_BIN'], panelPerms: { FINISH_BIN:'view', FINISH_IN:'view,del' } }
  assert.equal(canReverseFinish(user, 'FINISH_BIN'), false)
  user.panelPerms = { FINISH_BIN:'view,del' }
  assert.equal(canReverseFinish(user, 'FINISH_BIN'), true)
  assert.equal(canReverseFinish(user, 'FINISH_STOCK'), false)
})

test('撤销需可看记录及对应作业，并拥有该作业的撤销权', () => {
  for (const panel of ['FINISH_PICK', 'FINISH_MOVE']) {
    const record = panel + '_LOG'
    const user = { visiblePanels:[record, panel], pagePerms:{ [panel]:'view,add' } }
    assert.equal(canReverseFinish(user, record), false)
    user.pagePerms[panel] = 'view,del'
    assert.equal(canReverseFinish(user, record), true)
    user.visiblePanels = [panel]
    assert.equal(canReverseFinish(user, record), false)
    assert.equal(canReverseFinish({ isAdmin:true }, record), true)
  }
})

test('仓位告警和撤销提示支持英语和日语', () => {
  for (const locale of [en, ja]) {
    for (const key of ['请填写撤销原因（最多32字）','确认未发货并撤销','仓位库存不足，请核对差额',
      '仓库 · 仓位 · 批次 · 超出数量','确认负库存并提交','销售出库来源已失效或变化，请核对后处理']) {
      assert.ok(locale.biz[key], key)
    }
  }
})
