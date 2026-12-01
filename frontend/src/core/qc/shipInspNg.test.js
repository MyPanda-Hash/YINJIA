/**
 * shipInspNg.test.js —— 出货检验「不合格 → 不合格品处理单」回归钉子
 *
 * 【2026-11-30 用户口径】
 *   「出货检验（功能）和出货检验（表观）也需要实现当前的审批后才产生对应的不合格处理单,
 *     修改当前的实现方式,实现方式模仿当前的检验数据记录产生不合格处理单（来料）的实现模式。」
 *
 * 【本文件钉住什么】
 *   ① 来源/目标映射不变:功能→QC_BHC、表观→QC_BHCP;只认「总结论=不合格」;
 *   ② 前端**不再**在选「不合格」时建单:没有 ng-verdict、没有 POST /api/qc/shipInsp/ng;
 *   ③ 后端在审核/审批通过时调用 shipInspNgGenerate,并写链路/回填头字段/弃审级联;
 *   ④ 纸面仍保留出货检验单号+工单号两格(处理单自身的关联字段)。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import {
  isNgVerdict,
  NG_DISPOSITION_PANEL,
  NG_TARGETS,
  NG_VERDICT,
  ngTargetOf,
  SHIP_INSP_PANELS,
} from './shipInspNg.js'
import { qcSheetCfgs } from '../views/docSheetConfigs.js'

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const VUE = read('./QcProcInspSheet.vue')
const LIST = read('../views/PanelxList.vue')
const BTN = read('../../../../backend/src/main/java/com/yinjia/mes/service/ButtonService.java')
const MIG = read('../../../../tools/migrate-qc-ship-insp-ng-on-approval-20261130.sql')
const OLD_CONTROLLER = new URL(
  '../../../../backend/src/main/java/com/yinjia/mes/controller/QcShipInspNgController.java',
  import.meta.url,
)

test('① 来源/目标映射:功能→QC_BHC、表观→QC_BHCP;只认存储键「不合格」', () => {
  assert.deepEqual(SHIP_INSP_PANELS, ['QC_PROC_INSP', 'QC_ASM_INSP'])
  assert.equal(NG_DISPOSITION_PANEL, 'QC_BHC')
  assert.deepEqual(Object.keys(NG_TARGETS), ['QC_PROC_INSP', 'QC_ASM_INSP'])
  assert.equal(ngTargetOf('QC_PROC_INSP').panel, 'QC_BHC')
  assert.equal(ngTargetOf('QC_ASM_INSP').panel, 'QC_BHCP')
  assert.equal(ngTargetOf('QC_INSP'), null)
  assert.equal(NG_VERDICT, '不合格', '「不合格」是存储数据键(ADR-0001),不能被翻译成别的字')
  assert.equal(isNgVerdict({ 总结论: '不合格' }), true)
  assert.equal(isNgVerdict({ 总结论: ' 不合格 ' }), true)
  for (const verdict of ['合格', '', '   ', null, undefined, '部分不合格', '不合格(历史手写)']) {
    assert.equal(isNgVerdict({ 总结论: verdict }), false, `结论「${verdict}」不该算不合格`)
  }
})

test('② 前端不再在选「不合格」时建单/弹窗:只显示审批后回填的处理单链接', () => {
  // 旧即时入口全部下线
  assert.doesNotMatch(VUE, /ng-verdict|NG_VERDICT|canOpenNgDisposition/, '纸面不能再发“选不合格即建单”的信号')
  assert.doesNotMatch(LIST, /ng-verdict|onNgVerdict|openNgDisposition|ngOpening/, '面板不能再接即时建单')
  assert.doesNotMatch(LIST, /shipInsp\/ng/, '前端不能再调旧即时建单接口')
  assert.doesNotMatch(VUE, /request\.post\('\/qc\/shipInsp\/ng'/, '纸面不能直接请求建单')
  // 新入口:审批后回填的 head 字段 + 跳转链接
  assert.match(VUE, /props\.head\?\.\['不合格品处理单号'\]/, '链接锚点必须读审批后回填的处理单号')
  assert.match(VUE, /ngTargetOf\(props\.panelCode\)/, '链接目标按来源面板映射')
  assert.match(VUE, /gotoNg/, '缺 gotoNg 跳转')
  assert.match(VUE, /ngTarget\.value\.panel/, '跳转目标必须用映射里的目标面板')
  // 动作条仍只保留三个录入动作;旧的“去开处理单”按钮不回来
  assert.doesNotMatch(VUE, /qr-band-ng/, '旧的「去开不合格处理单」按钮样式钩子应已删除')
})

test('③ 后端在审核/审批通过时自动生单(不再由前端触发)', () => {
  // 审核、一级审批通过、二级审批通过三个入口各一次;实际对这两张单生效的是前两个
  const calls = BTN.match(/shipInspNgGenerate\(def\.code\(\), no, (?:currentUserName\(\)|operator)\)/g) || []
  assert.ok(calls.length >= 3, `审核/审批通过必须挂 shipInspNgGenerate(实际 ${calls.length} 处)`)
  assert.match(BTN, /new ShipInspNgSource\("QC_PROC_INSP", "出货检验（功能）"/)
  assert.match(BTN, /new ShipInspNgSource\("QC_ASM_INSP", "出货检验（表观）"/)
  assert.match(BTN, /"QC_BHC", "qc_bhc"/, '功能单目标是制程处理单')
  assert.match(BTN, /"QC_BHCP", "qc_bhc_cp"/, '表观单目标是成品处理单')
  assert.match(BTN, /"不合格"\.equals\(nz\(h\.get\("总结论"\)\)\)/, '服务端必须复核总结论=不合格')
  // 头字段仍要带齐,产成品入库按 工单号+工单行号+批次 扣减
  assert.match(BTN, /head\.put\("出货检验单号", no\)/)
  assert.match(BTN, /head\.put\("工单号"/)
  assert.match(BTN, /head\.put\("工单行号"/)
  assert.match(BTN, /head\.put\("批次号"/)
  // 链路/回填/弃审级联
  assert.match(BTN, /INSERT INTO form_flow_link/, '必须写 来源检验单→处理单 链路')
  assert.match(BTN, /backfillShipInspNgNo/, '必须回填检验单头 不合格品处理单号')
  assert.match(BTN, /shipInspNgUnauditCascade/, '弃审必须级联作废草稿处理单/已审批挡弃审')
  assert.match(BTN, /notifyAutoDraft\(src\.target\(\)/, '新生成草稿要通知品质审核')
  // 旧即时建单控制器已删除
  assert.equal(existsSync(OLD_CONTROLLER), false, 'QcShipInspNgController 应已删除')
})

test('④ 迁移:两张检验头表加隐藏链路列 + yj_field 登记', () => {
  assert.match(MIG, /qc_proc_insp_head.*不合格品处理单号|不合格品处理单号.*qc_proc_insp_head/s)
  assert.match(MIG, /qc_asm_insp_head.*不合格品处理单号|不合格品处理单号.*qc_asm_insp_head/s)
  assert.match(MIG, /COL_LENGTH\(N'dbo\.qc_proc_insp_head', N'不合格品处理单号'\)/)
  assert.match(MIG, /COL_LENGTH\(N'dbo\.qc_asm_insp_head', N'不合格品处理单号'\)/)
  assert.match(MIG, /panel_code = N'QC_PROC_INSP' AND col_name = N'不合格品处理单号'/)
  assert.match(MIG, /panel_code = N'QC_ASM_INSP' AND col_name = N'不合格品处理单号'/)
  assert.match(MIG, /place, seq, width, editable, required, hidden, visible\)/)
})

test('⑤ 不合格品处理单(制程)纸面:出货检验单号(参照 QC_PROC_INSP) + 工单号两格', () => {
  const cells = (qcSheetCfgs.QC_BHC.rows || []).flatMap((r) => r.cells || [])
  const insp = cells.find((c) => c.key === '出货检验单号')
  const wo = cells.find((c) => c.key === '工单号')
  assert.ok(insp, 'QC_BHC 纸面缺「出货检验单号」格')
  assert.ok(wo, 'QC_BHC 纸面缺「工单号」格')
  assert.equal(insp.label, '出货检验单号', 'label 即数据键(DocSheet 按 key 落库)')
  assert.equal(insp.refAllStatus, true, '参照候选不能按表头「单据状态」过滤(历史遗留列)')
  assert.deepEqual(insp.refExclude, ['文档编号'], '来源单的 YJ-QR-154 不能覆盖本单的 YJ-QR-59')
  assert.deepEqual(insp.refCarry['产品规格'], ['规格型号'])
  // 2026-12-01 用户口径(截图红框)「这个不合格处理单中的不合格报告去除掉」:
  //   原钉子要求「不合格报告单号格子不能丢」已被用户口径推翻 ⇒ 现在断言**必须没有**这一格。
  assert.ok(!cells.some((c) => c.key === '不合格报告单号'), '不合格报告单号已按用户要求下线')
  const rows = qcSheetCfgs.QC_BHC.rows || []
  const linkRow = rows.find((r) => (r.cells || []).some((c) => c.key === '出货检验单号'))
  assert.ok(linkRow && linkRow.kind === 'pairs', '出货检验单号必须落在 pairs 行里')
  assert.deepEqual((linkRow.cells || []).map((c) => c.key), ['出货检验单号', '工单号'],
    '出货检验单号 + 工单号 独占一行(2 格);挤进 4 格行会在窄窗把参照框压扁')
  // 问题来源 / 责任人 仍是同一行的两格(去掉不合格报告单号后不新增行)
  const srcRow = rows.find((r) => (r.cells || []).some((c) => c.key === '问题来源'))
  assert.deepEqual((srcRow.cells || []).map((c) => c.key), ['问题来源', '责任人'],
    '问题来源 + 责任人 一行两格(2026-12-01 去掉不合格报告单号)')
})

test('⑥ 不合格品处理单(成品)纸面:继承制程版式,只换标题/编号', () => {
  const cfg = qcSheetCfgs.QC_BHCP
  assert.ok(cfg, '缺 QC_BHCP 纸面配置(表观判不合格的去向)')
  assert.equal(cfg.titlePart1, '不合格品处理单')
  assert.equal(cfg.titlePart2, '成品')
  assert.ok(String(cfg.docno).includes('YJ-QR-59'), '成品单暂沿用 YJ-QR-59 系列编号')
  assert.deepEqual(cfg.rows.map((r) => r.kind), qcSheetCfgs.QC_BHC.rows.map((r) => r.kind),
    '成品单版式必须与制程单同形(继承)')
})
