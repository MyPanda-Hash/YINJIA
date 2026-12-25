import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import en from '../../i18n/locales/en.js'
import {
  QC_SELF_REC_DETAIL_PANEL,
  QC_SELF_REC_LINKS,
  selfRecDetailLink,
  selfRecJumpTarget,
  selfCatalogActionRow,
} from './qcSelfRecDetail.js'

/**
 * 检验数据汇总表（自制）—— 列表页呈现契约的回归。
 *
 * 对照来料那份(qcInspRecDetail.test.js):同样的「契约在、功能必须在」闸,
 * 防止再出现 2026-11-13 合并把 PanelxList 里的渲染/动作整段丢掉的事故。
 */

const SRC = readFileSync(new URL('../views/PanelxList.vue', import.meta.url), 'utf8')

const ADMIN = { isAdmin: true, visiblePanels: [] }

test('契约:面板码 + 两个可跳转单号列(记录 → 面板 / 来源 → 制程记录页)', () => {
  assert.equal(QC_SELF_REC_DETAIL_PANEL, 'QC_SELF_INSP_REC_DETAIL')
  assert.deepEqual({ ...QC_SELF_REC_LINKS }.检验数据记录单号, {
    kind: 'panel', target: 'QC_SELF_INSP_REC', title: '检验数据记录（自制）',
  })
  assert.deepEqual({ ...QC_SELF_REC_LINKS }.来源单号, {
    kind: 'route', target: '/rd/selfmadeEntry', panel: 'RD_SELFMADE', title: '制程记录录入',
  })
})

test('selfRecDetailLink:只在本面板、只对登记过的两列出链接', () => {
  assert.ok(selfRecDetailLink('QC_SELF_INSP_REC_DETAIL', '检验数据记录单号'))
  assert.ok(selfRecDetailLink('QC_SELF_INSP_REC_DETAIL', '来源单号'))
  assert.equal(selfRecDetailLink('QC_SELF_INSP_REC_DETAIL', '入库单号'), null)
  assert.equal(selfRecDetailLink('QC_INSP_REC_DETAIL', '检验数据记录单号'), null, '不能串到面板之外')
})

test('selfRecJumpTarget:面板型 ?docNo= / 路由型原样 path / 无权限一律 ok=false', () => {
  const rec = selfRecJumpTarget(ADMIN, '检验数据记录单号', 'ZZJY-2026-12-0001')
  assert.equal(rec.ok, true)
  assert.equal(rec.kind, 'panel')
  assert.equal(rec.path, '/panelx/list/QC_SELF_INSP_REC')
  assert.deepEqual(rec.query, { docNo: 'ZZJY-2026-12-0001' })

  const src = selfRecJumpTarget(ADMIN, '来源单号', 'ZL-2026-12-0001')
  assert.equal(src.ok, true)
  assert.equal(src.kind, 'route')
  assert.equal(src.path, '/rd/selfmadeEntry')
  assert.deepEqual(src.query, { docNo: 'ZL-2026-12-0001' })

  const denied = selfRecJumpTarget({ isAdmin: false, visiblePanels: [] }, '来源单号', 'ZL-2026-12-0001')
  assert.equal(denied.ok, false)
  assert.equal(denied.reason, 'no-permission')

  assert.equal(selfRecJumpTarget(ADMIN, '来源单号', '').reason, 'empty')
  assert.equal(selfRecJumpTarget(ADMIN, '不存在列', 'X').reason, 'unknown-column')
})

test('列表页必须 import 这份契约并真的渲染/跳转(不允许"契约在、功能不在")', () => {
  assert.match(SRC, /import\s*\{[^}]*QC_SELF_REC_DETAIL_PANEL[^}]*\}\s*from\s*'@core\/qc\/qcSelfRecDetail'/)
  assert.match(SRC, /import\s*\{[^}]*selfRecDetailLink[^}]*\}\s*from\s*'@core\/qc\/qcSelfRecDetail'/)
  assert.match(SRC, /import\s*\{[^}]*selfRecJumpTarget[^}]*\}\s*from\s*'@core\/qc\/qcSelfRecDetail'/)
  const at = SRC.indexOf('v-else-if="selfRecLinkKind(column.prop)')
  assert.ok(at > 0, '缺自制汇总表的单号跳转单元格分支')
  const cell = SRC.slice(at, SRC.indexOf('/>', at))
  assert.ok(cell.includes('class="doc-no-link"'), '必须是可点单号样式')
  assert.ok(cell.includes('@click.stop="openSelfRecLink(row, column.prop)"'), '点击要跳转')
  const fnAt = SRC.indexOf('function openSelfRecLink(')
  assert.ok(fnAt > 0, '缺 openSelfRecLink')
  const fn = SRC.slice(fnAt, SRC.indexOf('\n}', fnAt))
  assert.ok(fn.includes('selfRecJumpTarget('), '目标/权限判定必须走契约')
  assert.ok(fn.includes("tabs.open({ path: target.path"), '自定义页必须先登记页签(否则 docNo 被摘掉)')
  assert.ok(fn.includes('query: target.query'), '必须以 ?docNo= 定位目标单据')
})

test('英文词条齐备(面板名 + 菜单项)', () => {
  assert.ok(en.biz['检验数据汇总表（自制）'], '英文词典缺面板名')
})

test('采购检验来源使用自制路由，按底层来料检验查看权校验', () => {
  const jump = visiblePanels => selfRecJumpTarget({ visiblePanels }, '来源单号', ' IJ-2026-12-0123 ')
  assert.equal(jump(['RD_SELFMADE']).reason, 'no-permission')
  assert.equal(jump(['QC_INSP']).path, '/panelx/list/QC_SELF_INSP')
  assert.deepEqual(jump(['QC_INSP']).query, { docNo: 'IJ-2026-12-0123' })
})

test('只有待检采购行允许完成，使用目录主键而非报告主键', () => {
  const row = { id: 19, 目录行id: 72, 检验单号: 'IJ-0001', 检验状态: '正在检验中' }
  assert.equal(selfCatalogActionRow(row).id, 72)
  assert.equal(row.id, 19)
  assert.equal(selfCatalogActionRow({ ...row, 检验单号: 'ZL-0001' }), null)
  assert.equal(selfCatalogActionRow({ ...row, 目录行id: null }), null)
  assert.equal(selfCatalogActionRow({ ...row, 检验状态: '已完成检验' }), null)
})
