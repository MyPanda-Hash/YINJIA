/**
 * qcSkipInspect.test.js — 来料检验单「跳检审核 + 不合格率 + 是否全部入库」的回归闸(2026-12-09)。
 *
 * 用户口径(原文):
 *   「来料检验单加一个跳检审核按钮,可以不输入来料检验的合格数量,直接审核全部到采购入库单里面去。
 *     但是不影响后面的检验记录等,他们可以补检验但是已经不影响下面流程了。为了处理生产加急的问题」
 *   「并且来料检验单加一个不合格率,带到采购入库单那边过去,不合格率不是为了退货,可能只有几个料
 *     不合格没有问题。客户这边不用直接就退,基本上是全部入库的」
 * 追问确认:不合格率=明细行自动算(不合格数量÷送检数量);加行字段「是否全部入库」:是=全收、否=不良走退料;
 *   跳检审核=按送检数量全部入库、合格数量留空、不生暂收退回单。
 *
 * 本文件钉住「接线上不要断」的几处(纯逻辑已经在各自单测里):
 *   ① 后端按钮登记与动作分派(改名/漏登记 ⇒ 界面上没有按钮或点了报"未定义按钮规则");
 *   ② 后端分流唯一判据「是否全部入库」在 入库/退料 两侧都认;
 *   ③ 前端按钮显隐/置灰/确认走同一套口径,且保存前用**草稿口径**(否则合格数量必填会先把请求拦下来);
 *   ④ 不合格率 = 一条格式化口径(前端 sheetAutoRatio / 后端 inspNgRateText),不各写一遍;
 *   ⑤ yj_field 注册(迁移脚本)与译名。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { inspQtyDiffs } from './inspQtyCheck.js'
import { ratioPercentText } from '../core/views/sheetAutoRatio.js'

const LIST = readFileSync(new URL('../core/views/PanelxList.vue', import.meta.url), 'utf8')
const BTN = readFileSync(new URL('../../../backend/src/main/java/com/yinjia/mes/service/ButtonService.java', import.meta.url), 'utf8')
const CFG = readFileSync(new URL('../../../backend/src/main/java/com/yinjia/mes/service/PanelConfigService.java', import.meta.url), 'utf8')
const PERM = readFileSync(new URL('../../../backend/src/main/java/com/yinjia/mes/service/PanelPermissionService.java', import.meta.url), 'utf8')
const MIG = readFileSync(new URL('../../../tools/migrate-qc-insp-skip-audit-20261209.sql', import.meta.url), 'utf8')
const EN = readFileSync(new URL('../i18n/locales/en.js', import.meta.url), 'utf8')

/* ══════════════════ ① 后端:按钮登记 + 动作分派 + 权限 ══════════════════ */

test('PanelConfigService 下发了「跳检审核」这颗按钮(单动作组 ⇒ 工具栏直接可见)', () => {
  assert.match(CFG, /new String\[\]\{"跳检审核", "跳检审核"\}/)
})

test('ButtonService.callButton 认得「跳检审核」,且只服务来料检验单', () => {
  assert.match(BTN, /case "跳检审核" -> skipInspectionAudit\(def, formData\)/)
  assert.match(BTN, /private Map<String, Object> skipInspectionAudit\(/)
  assert.match(BTN, /if \(!"QC_INSP"\.equals\(def\.code\(\)\)\)\s*\n\s*throw new IllegalStateException\("「跳检审核」只用于来料检验单/)
})

test('跳检审核 = 把整单写成「是否全部入库=是」再走普通审核(不另起一套状态机)', () => {
  assert.match(BTN, /UPDATE qc_insp_detail SET 是否全部入库 = N'是'/)
  assert.match(BTN, /audit\(def, formData\)\)/)
})

test('权限:跳检审核与「审核」同一把尺子(audit 词 ∪ 本人自审)', () => {
  assert.match(PERM, /m\.put\("跳检审核", new String\[\]\{"audit"\}\)/)
  assert.match(PERM, /SELF_AUDIT_ACTIONS = Set\.of\("审核", "审批通过", "审批驳回", "跳检审核"\)/)
})

/* ══════════════════ ② 后端:分流唯一判据 ══════════════════ */

test('采购入库侧:是否全部入库=是 ⇒ 按送检数量全量入库;否则按合格数量', () => {
  assert.match(BTN, /private static double inboundQtyOf\(Map<String, Object> r\)/)
  assert.match(BTN, /if \("是"\.equals\(nz\(r\.get\("是否全部入库"\)\)\)\) return numOr\(r\.get\("送检数量"\)\)/)
  assert.match(BTN, /return numOr\(r\.get\("合格数量"\)\)/)
})

test('暂收退料侧:是否全部入库=是 的行**不**生成退回单', () => {
  assert.match(BTN, /if \(receiveAllOf\(r\)\) continue;/)
})

test('合格数量必填在「是」的行上放行(保存 + 审核 + 文档必填三处同口径)', () => {
  assert.match(BTN, /"是"\.equals\(nz\(it\.get\("是否全部入库"\)\)\)\) continue;/)
  assert.match(BTN, /boolean allIn = "是"\.equals\(nz\(row\.get\("是否全部入库"\)\)\)/)
  assert.match(BTN, /"QC_INSP"\.equals\(def\.code\(\)\) && "合格数量"\.equals\(f\.label\(\)\)/)
})

/* ══════════════════ ③ 前端:按钮显隐/置灰/确认/保存口径 ══════════════════ */

test('前端常量与按钮分派接线', () => {
  assert.match(LIST, /const SKIP_INSPECT_ACTION = '跳检审核'/)
  assert.match(LIST, /if \(action === SKIP_INSPECT_ACTION\) \{\s*\n\s*await doSkipInspectAudit\(\)/)
  assert.match(LIST, /async function doSkipInspectAudit\(\)/)
})

test('没审批权的人看不到这颗按钮(与「审核」同一条显隐规则)', () => {
  assert.match(LIST, /a !== SKIP_INSPECT_ACTION/)
})

test('状态口径与直审一致:只有草稿/修改中可跳检审核', () => {
  assert.match(LIST, /跳检审核: !current\.value \|\| String\(panelCode\.value\) !== 'QC_INSP'/)
  assert.match(LIST, /仅草稿可跳检审核/)
})

test('跳检审核前先按**草稿口径**保存(合格数量必填不会先把请求拦下来)', () => {
  assert.match(LIST, /saveInlineDraft\('保存为草稿', \{ silent: true, skipValidation: true \}\)/)
})

/* ══════════════════ ④ 不合格率:一条格式化口径 ══════════════════ */

test('前端行内自动算:不合格数量/送检数量 → 百分比文本', () => {
  assert.match(LIST, /ratioPercentText\(row\['不合格数量'\], row\['送检数量'\]\)/)
  assert.equal(ratioPercentText(20, 100), '20%')
  assert.equal(ratioPercentText(1, 3), '33.3%')
  assert.equal(ratioPercentText(null, 100), '', '没填不合格数量 ⇒ 留空,不写 0%')
  assert.equal(ratioPercentText(5, 0), '', '送检 0 ⇒ 算不出,留空')
})

test('后端同一份格式化:一位小数 + 去尾零 + 算不出留空', () => {
  assert.match(BTN, /static String inspNgRateText\(double bad, double sent\)/)
  assert.match(BTN, /static String inspNgRateText[\s\S]{0,220}Math\.round\(bad \/ sent \* 1000\.0\) \/ 10\.0\) \+ "%"/)
  // 不合格品处理单的「不合格品比例」也改成走这份(不再各写一遍)
  assert.match(BTN, /head\.put\("不合格品比例", inspNgRateText\(badQty, totQty\)\)/)
})

test('不合格率随链带到采购入库明细行', () => {
  assert.match(BTN, /line\.put\("不合格率", ngRate\)/)
  assert.match(BTN, /refreshInspNgRate\(no\)/)
})

/* ══════════════════ ⑤ 迁移脚本与译名 ══════════════════ */

test('迁移脚本:3 个物理列 + 3 个明细字段 + 9 语言译名', () => {
  assert.match(MIG, /qc_insp_detail ADD \[不合格率\] nvarchar\(50\) NULL/)
  assert.match(MIG, /qc_insp_detail ADD \[是否全部入库\] nvarchar\(10\) NULL/)
  assert.match(MIG, /bl_purchase_in ADD \[不合格率\] nvarchar\(50\) NULL/)
  assert.match(MIG, /N'QC_INSP', N'不合格率'/)   // 明细字段登记
  assert.match(MIG, /N'QC_INSP', N'是否全部入库'/)
  assert.match(MIG, /N'PURCHASE_IN', N'不合格率'/)
  assert.match(MIG, /scope, ref_key, locale, text, source/)
})

test('英文译名在(en.js 硬要求)', () => {
  assert.match(EN, /'跳检审核': 'Skip Inspection & Approve'/)
  assert.match(EN, /'已跳检审核，全部按送检数量生成采购入库单':/)
  assert.match(EN, /'跳检审核失败':/)
})

/* ══════════════════ ⑥ 数量差异软确认:是 的行不弹 ══════════════════ */

test('「是否全部入库=是」的行不弹数量差异(与后端同口径)', () => {
  assert.equal(inspQtyDiffs([{ 送检数量: 100, 合格数量: 80, 是否全部入库: '是' }]).length, 0)
  assert.equal(inspQtyDiffs([{ 送检数量: 100, 合格数量: 80 }]).length, 1)
})
