/**
 * mobileSelfmadePhotoPerm.test.js — 自制料制程拍照的权限接线(2026-12-17)
 *
 * 用户报障:「服务器上组织权限的手机扫码的面版和我们的功能对不上,没有自制料程拍照这一个」。
 * 根因是这一页原来复用 RD_SELFMADE(研发管理组)的权限 ⇒ 权限矩阵「手机扫码」组里没有它。
 * 这里钉住四层同码,任何一层掉回 RD_SELFMADE 都会在权限页/菜单/接口之间错位:
 *   ① 后端 PagePanelRegistry:页面级虚拟面板 MOBILE_SELFMADE_PHOTO 归「手机扫码」;
 *   ② 手机菜单与路由 meta 都挂 MOBILE_SELFMADE_PHOTO(电脑端 RD_SELFMADE 不动);
 *   ③ 手机取数接口认新码 ∪ 原 RD_SELFMADE(向下兼容);
 *   ④ 自制料附件查看同样认新码(只授手机拍照的角色才能看照片);
 *   ⑤ 迁移脚本给原 RD_SELFMADE 可见角色补授新码。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { menuTree } from './menus.js'

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const registry = read('../../../backend/src/main/java/com/yinjia/mes/service/PagePanelRegistry.java')
const controller = read('../../../backend/src/main/java/com/yinjia/mes/controller/SelfmadePhotoController.java')
const attachment = read('../../../backend/src/main/java/com/yinjia/mes/controller/AttachmentController.java')
const router = read('../router/index.js')
const menus = read('./menus.js')
const migration = read('../../../tools/migrate-mobile-selfmade-photo-perm-20261217.sql')

const CODE = 'MOBILE_SELFMADE_PHOTO'

test('PagePanelRegistry:自制料制程拍照登记为页面级虚拟面板,归「手机扫码」', () => {
  assert.match(registry, /String MOBILE_SELFMADE_PHOTO = "MOBILE_SELFMADE_PHOTO"/)
  assert.match(registry,
    /new PagePanelDef\(MOBILE_SELFMADE_PHOTO, "自制料制程拍照", "手机扫码", MOBILE_SELFMADE_PHOTO_ACTIONS\)/)
  const acts = registry.slice(registry.indexOf('MOBILE_SELFMADE_PHOTO_ACTIONS ='), registry.indexOf('MOBILE_SELFMADE_PHOTO_ACTIONS =') + 200)
  assert.match(acts, /\{"view",\s*"可见"\}/)
  assert.match(acts, /\{"query",\s*"查询"\}/)
})

test('菜单与路由:手机入口用新页面码;电脑端 RD_SELFMADE 入口原样保留', () => {
  const scan = menuTree.find((n) => n.code === 'mobileScan')
  const leaf = scan.children.find((c) => c.code === 'selfmadePhoto').children[0]
  assert.equal(leaf.code, 'mobileSelfmadePhoto')
  assert.equal(leaf.path, '/panelx/list/MOBILE_SELFMADE_PHOTO')
  assert.equal(leaf.panelCode, CODE)
  assert.match(router, new RegExp(`code: 'mobileSelfmadePhoto', panelCode: '${CODE}'`))
  // 电脑端两处入口仍是 RD_SELFMADE(本次不搬)
  assert.match(router, /code: 'rdSelfmadeEntry', panelCode: 'RD_SELFMADE'/)
  assert.match(menus, /code: 'rdSelfmadeEntry'[^\n]*panelCode: 'RD_SELFMADE'/)
})

test('后端闸门:取数认 新码 ∪ RD_SELFMADE;附件查看也认新码', () => {
  assert.match(controller,
    /requirePanelViewAny\(PagePanelRegistry\.MOBILE_SELFMADE_PHOTO, SelfmadePhotoService\.PANEL\)/)
  assert.match(attachment, /SelfmadePhotoService\.PANEL\.equals\(panelCode\)/)
  assert.match(attachment, /requirePanelViewAny\(panelCode, PagePanelRegistry\.MOBILE_SELFMADE_PHOTO\)/)
})

test('迁移:给有 RD_SELFMADE 查看权的角色补授新页面码(幂等)', () => {
  assert.match(migration, new RegExp(`N'${CODE}'`))
  assert.match(migration, /rp\.panel_code = @src/)
  assert.match(migration, /LIKE '%,view,%'/)
  assert.match(migration, /NOT EXISTS \(SELECT 1\s+FROM dbo\.yj_role_panel/s)
  assert.match(migration, /RESULT: MOBILE-SELFMADE-PHOTO-PERM-READY/)
})
