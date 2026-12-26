/**
 * qcSelfCatalogAuditColor.test.js — 待检验目录（自制）单号「已审核变蓝、未审核正常」(2026-12-26)
 *
 * 用户口径:「对应的单据已审核后改成蓝色，未审核正常」
 * 钉住:
 *   ① 视图 v_qc_self_catalog 新增 检验数据记录已审核 / 来源单已审核 两个隐藏标记字段:
 *      - 检验数据记录(ZJY/ZZJY)按 QC_SELF_INSP_REC 的 单据状态=已审核;
 *      - 来源单号 IJ-… 按 QC_INSP 的 yj_doc_status.shr(无状态行时回退 qc_insp.审核时间/单据状态);
 *      - 旧制程来源按 RD_SELFMADE 的 yj_doc_status.shr;
 *   ② 目录纸张两列单号文本按标记加 .cs-no-audited(蓝色),未审核保持默认色;
 *   ③ 新字段进 yj_field(hidden=1/visible=0) + en/ja 译名,迁移登记入 db-migrations.txt。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const sheet = read('./QcSelfCatalogSheet.vue')
const migRel = '../../../../tools/migrate-self-catalog-audit-color-20261226.sql'
const mig = read(migRel)
const manifest = read('../../../../tools/db-migrations.txt')

test('① 前端:检验数据记录单号/来源单号按已审核标记变蓝,未审核正常', () => {
  assert.match(sheet, /REC_AUDITED: '检验数据记录已审核'/, '记录单号已审核标记键')
  assert.match(sheet, /SRC_AUDITED: '来源单已审核'/, '来源单号已审核标记键')
  assert.match(sheet, /function isAudited\(v\)/, '统一的已审核判定(兼容 是/1/true)')
  assert.match(sheet, /class="cs-no-text" :class="\{ 'cs-no-audited': isAudited\(row\[K\.REC_AUDITED\]\) \}"/,
    '检验数据记录单号按状态变蓝')
  assert.match(sheet, /class="cs-no-text" :class="\{ 'cs-no-audited': isAudited\(row\[K\.SRC_AUDITED\]\) \}"/,
    '来源单号按状态变蓝')
  assert.match(sheet, /\.cs-no-text\.cs-no-audited \{ color: #1f5fa8; font-weight: 600; \}/, '已审核为蓝色')
})

test('② 迁移:视图补两个已审核标记(记录状态/来源单状态)且保持原列', () => {
  assert.ok(existsSync(new URL(migRel, import.meta.url)), '迁移文件存在')
  assert.match(mig, /CREATE OR ALTER VIEW dbo\.v_qc_self_catalog/, '重建目录视图')
  assert.match(mig, /r\.目录行id, r\.检验单号, r\.目录单号,/, '保留 2026-12-24 的三个隐藏列')
  assert.match(mig, /CASE WHEN r\.单据状态 = N''已审核'' THEN N''是'' ELSE N'''' END AS 检验数据记录已审核/,
    '检验数据记录已审核取自单据状态')
  assert.match(mig, /r\.来源单号 LIKE N''IJ-%''/, '采购来源按 IJ 前缀走 QC_INSP')
  assert.match(mig, /s\.panel_code = N''QC_INSP''/, '来源单 IJ 查 QC_INSP 状态')
  assert.match(mig, /s\.panel_code = N''RD_SELFMADE''/, '旧制程来源查 RD_SELFMADE 状态')
  assert.match(mig, /i\.审核时间 IS NOT NULL OR i\.单据状态 = N''已审核''/, 'QC_INSP 无状态行时回退单头')
  assert.match(mig, /AS 来源单已审核/, '来源单已审核列')
  assert.match(mig, /WHERE r\.检验状态=N''正在检验中''/, '目录仍只列正在检验中')
})

test('③ 迁移:两个字段登记为隐藏字段+译名,并登记到迁移链', () => {
  assert.match(mig, /col_name = N'检验数据记录已审核'/, '字段 1 存在检查')
  assert.match(mig, /col_name = N'来源单已审核'/, '字段 2 存在检查')
  assert.match(mig, /hidden = 1, visible = 0/, '两字段隐藏不进纸面')
  assert.match(mig, /Inspection Record Audited/, '字段 1 en 译名')
  assert.match(mig, /Source Document Audited/, '字段 2 en 译名')
  assert.match(mig, /検査記録承認済/, '字段 1 ja 译名')
  assert.match(mig, /転送元伝票承認済/, '字段 2 ja 译名')
  assert.match(mig, /RAISERROR\(N'\[FAIL\] 待检验目录（自制）审核标记视图\/字段自检失败'/, '自检失败回滚')
  assert.match(manifest, /migrate-self-catalog-audit-color-20261226\.sql/, '已登记到迁移链')
})
