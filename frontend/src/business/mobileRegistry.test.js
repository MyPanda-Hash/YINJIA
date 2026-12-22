import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { flatMenus, menuTree } from './menus.js'

test('每个手机扫码入口都有唯一且同名的角色权限，保留混料内的半成品打印', () => {
  const source = readFileSync(new URL(
    '../../../backend/src/main/java/com/yinjia/mes/service/PagePanelRegistry.java', import.meta.url), 'utf8')
  const constants = new Map(Array.from(source.matchAll(/public static final String (\w+) = "(\w+)"/g),
    ([, key, value]) => [key, value]))
  const registered = new Map()
  for (const [, key, name] of source.matchAll(/new PagePanelDef\("?([\w]+)"?,\s*"([^"]+)",\s*"手机扫码"/g)) {
    const code = constants.get(key) || key
    assert.ok(!registered.has(code), code)
    registered.set(code, name)
  }
  for (const item of flatMenus(menuTree.filter(m => m.code === 'mobileScan'))) {
    assert.equal(registered.get(item.panelCode), item.title, item.path)
    registered.delete(item.panelCode)
  }
  assert.deepEqual([...registered], [['SEMI_PRINT', '半成品打印']])
})
