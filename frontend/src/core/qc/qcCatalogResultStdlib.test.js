import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

/**
 * 待检验目录「是否合格」(2026-12-02 用户口径):
 *   「合不合格用标准库来维护。可以增加，并且是必填才能完成。」
 *
 * 守四条线(任何一条断了,现场就退回「写死合格/不合格 + 不选也能完成」):
 *   ① 元数据:QC_CATALOG.是否合格 = 标准库 + 库编码(迁移脚本),候选才能增删;
 *   ② 渲染层:弹窗里的候选取自标准库(/stdlib/list),并挂「标准库维护」入口
 *     —— 只改元数据不挂入口 = 用户没法「增加」(AGENTS §5②);
 *   ③ 前端必填:doComplete 空值直接拦(不发请求);
 *   ④ 服务端必填:QcCatalogService.completeRow 空值抛错(绕过按钮也拦)。
 *
 * 为什么用源码断言而不是渲染测试:本仓没有 Vue 挂载环境的单测基建(全仓同款做法),
 * 而这四条都是「行为契约」级别的约定,断了就是功能回退。
 */
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')

const sheet = read('../views/QcCatalogCompleteDialog.vue')
test('外部来料、自制共用完成检验弹窗', () => {
  const view = read('../views/QcCatalogSheet.vue')
  assert.match(view, /<QcCatalogCompleteDialog .*:submit="callCatalog"/)
  assert.match(view, /completeDialog\.value\.open\(row\)/)
  assert.match(view, /engine\.callButton\(\{\s*panelCode: props\.panelCode,/)
})
const migration = read('../../../../tools/migrate-qc-catalog-result-stdlib-20261202.sql')
const service = read('../../../../backend/src/main/java/com/yinjia/mes/service/QcCatalogService.java')

const LIB = 'qc.catalog_result'

test('① 元数据:是否合格切标准库(库编码由 dict_sql 下发,不是写死 VALUES)', () => {
  assert.match(
    migration,
    new RegExp(`SET data_type = N'标准库', dict_sql = N'${LIB}'`),
    `迁移脚本必须把 是否合格 改成 data_type=标准库 + dict_sql=${LIB}`,
  )
  assert.match(migration, /panel_code = N'QC_CATALOG' AND label = N'是否合格'/, '窄条件:只动本面板本字段')
  assert.match(migration, /ISNULL\(asp_cancel, 'N'\) <> 'Y'/, '播种必须避开已停用/已删除条目(不复活用户删过的)')
  assert.doesNotMatch(
    migration,
    /dict_sql = N'SELECT v FROM \(VALUES/,
    '不许留下写死 VALUES 的下拉字典(那就还是"改不了")',
  )
})

test('② 渲染层:候选取自标准库,并挂「标准库维护」入口(用户要的"可以增加")', () => {
  assert.match(sheet, /request\.get\('\/stdlib\/list'/, '弹窗候选必须从 /stdlib/list 取(标准库)')
  assert.match(sheet, new RegExp(`QUALIFIED_LIB_FALLBACK = '${LIB}'`), `库编码兜底必须是 ${LIB}`)
  assert.match(sheet, /StdLibManager/, '必须挂共用标准库维护组件')
  assert.match(sheet, /⧉ \{\{ tt\('标准库维护'\) \}\}/, '必须有「⧉ 标准库维护」文字入口')
  assert.match(sheet, /loadQualifiedOptions\(\)/, '打开弹窗/维护后要重取候选(改完即时生效)')
  // 停用条目不得进业务下拉:不带 all=1
  assert.doesNotMatch(sheet, /\/stdlib\/list'[^)]*all:\s*1/, '业务下拉不许拉停用条目')
})

test('③ 前端必填:未选「是否合格」不发请求,并提示', () => {
  assert.match(
    sheet,
    /if \(!qualified\) \{\s*\n\s*return ElMessage\.warning\(tt\('请先选择「是否合格」再完成检验（必填）'\)\)/,
    'doComplete 必须先拦空值再 callCatalog',
  )
  // 提交时传的是**去掉首尾空格**的值(空白串也不算填了)
  assert.match(sheet, /const qualified = String\(completeQualified\.value \?\? ''\)\.trim\(\)/, '必填判定要去空白')
  assert.match(sheet, /是否合格: qualified \}/, '提交的是校验后的值')
  assert.match(sheet, /class="cs-req"/, '必填要有红星(必填要看得出来)')
})

test('④ 服务端必填:completeRow 空值抛错(绕过按钮直接调接口同样拦)', () => {
  assert.match(
    service,
    /String q = str\(qualified\)\.trim\(\);\s*\n\s*if \(q\.isEmpty\(\)\) \{\s*\n\s*throw new IllegalStateException\("「是否合格」为必填项/,
    'completeRow 必须先拦空值再校验挂靠单据',
  )
  assert.match(service, /是否合格=\?[\s\S]{0,120}ST_DONE, q, user, rowId/, '落库写的是校验后的值')
  assert.doesNotMatch(service, /q\.isBlank\(\) \? null : q/, '不许再留"空值写 NULL"的老分支')
})
