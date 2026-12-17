import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { allNodes } from '../dashboard/flowSpec.js'
import {
  QC_SELF_CATALOG_PANEL,
  QC_SELF_CATALOG_COLUMNS,
  exportHeaderRow,
  exportRow,
} from './qcSelfCatalogColumns.js'

/**
 * 待检验目录（自制）—— 列契约 + 列表页接线回归。
 *
 * 这份闸守两件事:
 *  ① 列定义 = 视图 v_qc_self_catalog 的列(改列必须改 qcSelfCatalogColumns.js,别在组件里裸写);
 *  ② 纸面组件与 PanelxList 的接线真的在(2026-11-13 合并丢过一段代码,同类事故要有闸)。
 */

const SRC = readFileSync(new URL('../views/PanelxList.vue', import.meta.url), 'utf8')
const SHEET = readFileSync(new URL('../views/QcSelfCatalogSheet.vue', import.meta.url), 'utf8')

test('列契约:9 列、顺序与来料目录同构(末两列 = 记录单号 + 来源单号)', () => {
  assert.equal(QC_SELF_CATALOG_PANEL, 'QC_SELF_CATALOG')
  assert.deepEqual(QC_SELF_CATALOG_COLUMNS.map((c) => c.label), [
    '检测物料类别', '物料名称', '物料编码', '主批次', '送检数量',
    '检验状态', '是否合格', '检验数据记录单号', '来源单号',
  ])
  // 「检验记录目录」分组 = 主批次之后的 6 列
  assert.deepEqual(QC_SELF_CATALOG_COLUMNS.filter((c) => c.group).map((c) => c.label), [
    '主批次', '送检数量', '检验状态', '是否合格', '检验数据记录单号', '来源单号',
  ])
  // 单号两列必须标出 link(纸面据此渲染 📄/↗)
  assert.deepEqual(QC_SELF_CATALOG_COLUMNS.filter((c) => c.link).map((c) => c.label),
    ['检验数据记录单号', '来源单号'])
})

test('导出 Excel:表头 = 列名,行按列定义取值(缺列给空串)', () => {
  assert.deepEqual(exportHeaderRow(), QC_SELF_CATALOG_COLUMNS.map((c) => c.label))
  const row = { 检测物料类别: '原料', 物料名称: '八水合氧氯化锆', 送检数量: 100 }
  const out = exportRow(row)
  assert.equal(out.length, QC_SELF_CATALOG_COLUMNS.length)
  assert.equal(out[0], '原料')
  assert.equal(out[4], 100)
  assert.equal(out[8], '')
  assert.deepEqual(exportRow(null), QC_SELF_CATALOG_COLUMNS.map(() => ''))
})

test('纸面组件:纸张 + 两行表头 + 归块 + 单号链接 + 脚注(照来料目录)', () => {
  assert.match(SHEET, /class="catalog-sheet"/, '必须是纸张容器(打印样式按 .catalog-sheet 生效)')
  assert.match(SHEET, /rowspan="2"/, '两行表头')
  assert.match(SHEET, /:colspan="catalogCols\.length"/, '「检验记录目录」跨列')
  assert.ok(SHEET.includes('isGroupHead(i, K.CAT)'), '类别归块')
  assert.ok(SHEET.includes('isMatHead(i)'), '物料名称合并')
  assert.ok(SHEET.includes('openDoc(row[K.REC])'), '检验数据记录单号可查看')
  assert.ok(SHEET.includes('gotoRecord(row[K.REC])'), '检验数据记录单号可跳转')
  assert.ok(SHEET.includes('gotoSrc(row[K.SRC])'), '来源单号可跳转制程记录')
  assert.ok(SHEET.includes("tt('暂无待检验的自制记录，自制料录入保存后自动带出')"), '空态文案')
  // 不照搬「完成检验」:自制记录审批通过即完成(注释里提到该词不算,查的是按钮/动作)
  assert.ok(!/tt\('完成检验'\)|>完成检验<|openComplete\(/.test(SHEET), '自制目录不应有「完成检验」按钮')
})

test('纸面组件:定位/导出 通过 defineExpose 暴露给 PanelxList', () => {
  assert.match(SHEET, /defineExpose\(\{\s*exportSelfCatalogExcel,\s*applyLocate,\s*clearLocate\s*\}\)/)
})

test('PanelxList 接线:纸张分支 + 文书式 + 只读 + 导出映射 + 定位白名单', () => {
  assert.match(SRC, /import QcSelfCatalogSheet from '\.\/QcSelfCatalogSheet\.vue'/)
  assert.ok(SRC.includes(`panelCode === 'QC_SELF_CATALOG'`), '缺纸张分支')
  assert.ok(SRC.includes('<QcSelfCatalogSheet'), '缺组件渲染')
  assert.ok(SRC.includes("'RD_FILTER_EFF', 'QC_CATALOG', 'QC_INSP_REC',"), 'isApprovalDoc 名单锚点变了')
  assert.ok(SRC.includes("'QC_SELF_CATALOG',"), 'isApprovalDoc 必须含自制目录')
  assert.ok(SRC.includes("QC_SELF_CATALOG: 'exportSelfCatalogExcel'"), '导出映射缺失')
  assert.ok(SRC.includes("const ROW_LOCATE_PANELS = ['QC_SELF_CATALOG']"), '定位白名单缺失')
  assert.ok(SRC.includes('approvalSheetRef.value.applyLocate(condition)'), '查询必须交给纸面定位')
  assert.ok(SRC.includes('await approvalSheetRef.value.applyLocate(condition)'), '必须 await(拿到 Promise 会恒判 0 行)')
})

test('英文词条齐备(AGENTS §2.1)', () => {
  const en = readFileSync(new URL('../../i18n/locales/en.js', import.meta.url), 'utf8')
  for (const key of [
    '待检验目录（自制）',
    '暂无待检验的自制记录，自制料录入保存后自动带出',
  ]) {
    assert.ok(en.includes(`'${key}'`), `en.js 缺词条: ${key}`)
  }
})

test('两份目录脚注及流程看板提示均指向对应的检验数据汇总表，译名与菜单一致', async () => {
  const external = '检验数据汇总表（外部来料）'
  const footnote = (src) => src.match(/class="cs-note-sub">\s*\{\{\s*tt\('([^']+)'\)/)?.[1]
  const hints = [
    [footnote(readFileSync(new URL('../views/QcCatalogSheet.vue', import.meta.url), 'utf8')), external],
    [footnote(SHEET), '检验数据汇总表（自制）'],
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
