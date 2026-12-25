import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { canDo } from '../core/auth/panelAccess.js'

const source = name => readFileSync(new URL(
  '../../../backend/src/main/java/com/yinjia/mes/controller/' + name + '.java', import.meta.url), 'utf8')
const mix = source('MixScanController')

for (const [path, page, action] of [
  ['unconfirmed', 'MOBILE_MIX_CONFIRM', '"query"'],
  ['confirm', 'MOBILE_MIX_CONFIRM', 'PERM_SAVE'],
  ['bySemi', 'MOBILE_MIX_QUERY', '"query"'],
]) {
  test('混料独立授权 /' + path, () => {
    const block = mix.split('Mapping("/' + path + '")')[1].split('\n    }')[0]
    assert.ok(block.includes('requirePanelView(PagePanelRegistry.' + page + ')'))
    assert.ok(block.includes('requireAnyPerm(PagePanelRegistry.' + page + ','))
    assert.ok(block.includes(', ' + action + ')'))
    assert.doesNotMatch(block, /PagePanelRegistry\.MIX_SCAN/)
  })
}

test('灌料打标查询及打印使用独立权限', () => {
  const frame = source('FrameLabelController')
  assert.doesNotMatch(frame, /PagePanelRegistry\.SEMI_PRINT/)
  for (const word of ['query', 'print']) {
    assert.match(frame, new RegExp('requireAnyPerm\\(PagePanelRegistry\\.MOBILE_FRAME_LABEL,.*"' + word + '"\\)'))
  }
  for (const path of ['print', 'reprint', 'printed']) {
    const block = frame.split('Mapping("/' + path + '")')[1].split('\n    }')[0]
    assert.match(block, /requirePrint\(\);/)
  }
})

test('查询角色不能由扫码混料及半成品打印权限获得确认和灌料打印权限', () => {
  const user = { pagePerms: { MIX_SCAN: '*', SEMI_PRINT: '*', MOBILE_MIX_QUERY: 'view,query', MOBILE_FRAME_LABEL: 'view,query' } }
  assert.equal(canDo(user, 'MOBILE_MIX_CONFIRM', 'save'), false)
  assert.equal(canDo(user, 'MOBILE_MIX_QUERY', 'query'), true)
  assert.equal(canDo(user, 'MOBILE_FRAME_LABEL', 'query'), true)
  assert.equal(canDo(user, 'MOBILE_FRAME_LABEL', 'print'), false)
})
