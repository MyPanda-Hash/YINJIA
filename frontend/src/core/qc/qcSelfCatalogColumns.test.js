import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { allNodes } from '../dashboard/flowSpec.js'
import { QC_CATALOGS, exportHeaderRow, exportRow } from './qcCatalogColumns.js'

const SRC = readFileSync(new URL('../views/PanelxList.vue', import.meta.url), 'utf8')
const SHEET = readFileSync(new URL('../views/QcCatalogSheet.vue', import.meta.url), 'utf8')

test('两份目录在同一张纸上按面板分流，检验单共用，报告独立', () => {
  const component = SRC.match(/<QcCatalogSheet\b[\s\S]*?\/>/)?.[0]
  assert.ok(component?.includes('QC_CATALOG') && component.includes('QC_SELF_CATALOG'))
  assert.ok(component.includes(':panel-code="panelCode"'))
  assert.ok(!SRC.includes('<QcSelfCatalogSheet'))
  assert.equal(QC_CATALOGS.QC_CATALOG.reportPanel, 'QC_INSP_REC')
  assert.equal(QC_CATALOGS.QC_SELF_CATALOG.reportPanel, 'QC_SELF_INSP_REC')
  assert.equal(QC_CATALOGS.QC_SELF_CATALOG.title, '待检验目录（自制）')
  assert.ok(SHEET.includes('tt(catalog.title)') && SHEET.includes('tt(catalog.note)'))
  assert.ok(SHEET.includes("openDoc(row[K.INSP], 'QC_INSP', row)"))
  assert.ok(SHEET.includes("gotoDoc(row[K.INSP], 'QC_INSP')"))
  assert.ok(SHEET.includes('openDoc(row[K.REC], catalog.reportPanel, row)'))
  assert.ok(SHEET.includes('gotoDoc(row[K.REC], catalog.reportPanel)'))
  assert.ok(SHEET.includes("panel === 'QC_INSP' && props.panelCode === 'QC_SELF_CATALOG'"))
  assert.ok(SHEET.includes('? SELF_PURCHASE_PATH :'))
  assert.doesNotMatch(SHEET, /selfmadeEntry|QC_SELF_INSP['"]|目录行id/)
})

test('共用真实目录行完成、删除、状态刷新和定位', () => {
  assert.ok(SHEET.includes('completeDialog.value.open(row)'))
  assert.ok(SHEET.includes("callCatalog('删除记录', { id: row.id })"))
  assert.match(SHEET, /engine\.callButton\(\{\s*panelCode: props.panelCode,/)
  assert.ok(SHEET.includes('engine.getFormDescriptor({ panelCode: props.panelCode, code: no })'))
  assert.ok(SHEET.includes('r?.[K.STATUS] !== QC_STATUS_DONE'))
  assert.match(SRC, /ROW_LOCATE_PANELS = \[[^\]]*'QC_SELF_CATALOG'/)
  assert.ok(SRC.includes('await approvalSheetRef.value.applyLocate(condition)'))
})

test('两份待检目录都在完成检验旁显示删除按钮，确认前可核对批次和关联单号', async () => {
  const buttons = SHEET.match(/<td class="c-op no-print">[\s\S]*?<\/td>/)?.[0]
  assert.ok(buttons)
  assert.doesNotMatch(buttons, /panelCode|QC_SELF_CATALOG|QC_CATALOG/)
  assert.match(buttons, /openComplete\(row\)[\s\S]*class="cs-act danger"[\s\S]*doDelete\(row\)/)
  assert.ok(buttons.includes(`:aria-label="tt('删除目录记录')"`))
  const remove = SHEET.slice(SHEET.indexOf('async function doDelete(row)'), SHEET.indexOf('const docVisible'))
  assert.match(remove, /row\[K.BATCH\], inspectionLabel\(row\), row\[K.REC\]/)
  assert.match(remove, /await ElMessageBox\.confirm\([\s\S]*catch \{ return \}[\s\S]*callCatalog\('删除记录'/)
  for (const locale of ['en', 'ja']) {
    const { biz } = (await import('../../i18n/locales/' + locale + '.js')).default
    for (const [, key] of remove.matchAll(/tt\('([^']+)'\)/g)) {
      assert.ok(biz[key] && biz[key] !== key, locale + ' ' + key)
    }
  }
})

test('自制采购沿用来料目录十列、打印和导出，与来源制程无关', () => {
  assert.ok(SRC.includes("QC_SELF_CATALOG: 'exportCatalogExcel'"))
  assert.ok(SHEET.includes('defineExpose({ exportCatalogExcel, applyLocate, clearLocate })'))
  assert.ok(SHEET.includes('tt(catalog.value.title)'))
  assert.ok(SHEET.includes('body.approval-printing .catalog-sheet .no-print'))
  const labels = ['检测物料类别', '物料名称', '物料编码', '规格型号', '批次号', '数量',
    '检验状态', '是否合格', '检验单号', '检验数据记录单号']
  assert.deepEqual(exportHeaderRow(), labels)
  const row = { id: 111, 检验单号: 'IJ-0001', 检验数据记录单号: 'ZZJY-0001',
    规格型号: 'A', 行号: 3, 批次号: '1225', 数量: '10kg', 来源单号: 'ZL-旧制程' }
  assert.deepEqual(exportRow(row), labels.map(key => key === '检验单号' ? 'IJ-0001#3' : row[key]))
})

test('两份目录脚注及流程看板提示均指向对应的检验数据汇总表，译名与菜单一致', async () => {
  const external = '检验数据汇总表（外部来料）'
  const hints = [
    [QC_CATALOGS.QC_CATALOG.note, external],
    [QC_CATALOGS.QC_SELF_CATALOG.note, '检验数据汇总表（自制）'],
    [allNodes().find((n) => n.code === 'QC_CATALOG')?.note, external],
  ]
  for (const [hint, title] of hints) assert.ok(hint?.includes(title), title)
  for (const locale of ['en', 'ja', 'zh-TW', 'ko', 'de', 'es', 'fr', 'ru', 'th', 'vi']) {
    const { biz } = (await import('../../i18n/locales/' + locale + '.js')).default
    for (const [hint, title] of hints) {
      assert.ok(biz[title] && biz[hint]?.includes(biz[title]), locale + ' ' + hint)
    }
  }
})
