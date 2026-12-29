import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const svc = readFileSync(fileURLToPath(new URL('../../../../backend/src/main/java/com/yinjia/mes/service/ProductDocBoard.java', import.meta.url)), 'utf8')

/**
 * 2026-12-12 用户口径：「产品文件列表的填写人应该是对应的产品信息表的编辑人，第一行的 B-97-02 错了」。
 * 原实现取制单人 asp_user1（建单人）；编辑人才是「最后保存这张单的人」，也就是用户眼里的填写人。
 */
test('① 填写人优先取「编辑人」，SQL 同时取出制单人作兜底', () => {
  const at = svc.indexOf('static String filler(')
  assert.ok(at > 0, '缺 filler')
  const body = svc.slice(at)
  assert.match(svc, /ISNULL\(h\.编辑人,N''\) AS editor/, '要把 编辑人 取出来')
  assert.match(svc, /ISNULL\(h\.asp_user1,N''\) AS creator/, '要保留制单人作兜底')
  const editorAt = body.indexOf('if (!editor.isEmpty()) return editor;')
  const creatorAt = body.indexOf('row.get("creator")')
  assert.ok(editorAt > 0, '编辑人非空要直接返回')
  assert.ok(creatorAt > editorAt, '制单人兜底必须在编辑人之后')
})

test('② 回退链：编辑人 → 制单人转姓名 → 制单人账号（历史迁移单不空列）', () => {
  const at = svc.indexOf('static String filler(')
  const body = svc.slice(at)
  assert.match(svc, /creatorUser\.username=LTRIM\(RTRIM\(info\.creator\)\)/)
  assert.match(svc, /creatorUser\.real_name AS creatorName/)
  assert.match(body, /row\.get\("creatorName"\)/, '制单人账号要转姓名')
  assert.match(body, /return name\.isBlank\(\) \? acc : name;/, '取不到姓名的老账号退回账号本身')
})
