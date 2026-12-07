/**
 * mobileReportNgWarn.test.js —— 「出货检验判不合格 → 扫码报工弹窗提示(不阻断)」的回归钉子
 *
 * 【用户口径(2026-12-04)】
 *   「当前的出货检验判定不合格后,能给到生产那边提示即可,比如我扫码准备报工的时候出现弹窗提示
 *    被出货检验（功能）判定为不合格,是否继续生产？这种形式实现。而不是直接阻断,然后再根据
 *    不合格处理单进行处理。」
 *
 * 【钉住的东西】
 *   · 后端 `/px/workReport/context` 把 `质检不合格` 下发给手机报工页;
 *   · 该字段只由 QcNgNotice 读**已审核**的工序检验单(总结论=不合格 或 明细不良>0),并带出
 *     自动生成的不合格品处理单号/状态;
 *   · 前端扫码/查完工单后**弹一次**确认框(继续报工/先不报),页面常驻提示条;
 *   · **不阻断**:提交路径里没有任何因 `质检不合格` 提前 return/拦截的写法;
 *   · 新增文案都有 en 译名(AGENTS §2.1)。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const MOBILE = readFileSync(new URL('./MobileReport.vue', import.meta.url), 'utf8')
const CTRL = readFileSync(new URL('../../../../backend/src/main/java/com/yinjia/mes/controller/WorkReportController.java', import.meta.url), 'utf8')
const NOTICE = readFileSync(new URL('../../../../backend/src/main/java/com/yinjia/mes/service/QcNgNotice.java', import.meta.url), 'utf8')
const EN = readFileSync(new URL('../../i18n/locales/en.js', import.meta.url), 'utf8')

test('① 后端下发「质检不合格」:只读已审核单,带不合格数量与处理单号', () => {
  assert.match(CTRL, /out\.put\("质检不合格", QcNgNotice\.ofLine\(jdbc, no, \(int\) num\(head\.get\("工单行号"\)\)\)\)/,
    '报工上下文必须下发质检不合格清单')
  // 只认已审核(草稿/审批中的结论不算事实) + 排除作废/中止
  assert.match(NOTICE, /JOIN dbo\.yj_doc_status st ON st\.panel_code = \? AND st\.doc_no = h\.\[单据编号\]/,
    '必须联单据状态判已审核')
  assert.match(NOTICE, /st\.shr IS NOT NULL/, '只提示已审核的检验单')
  assert.match(NOTICE, /ISNULL\(st\.canceled,'N'\)<>'Y'/, '作废单不提示')
  assert.match(NOTICE, /ISNULL\(st\.stopped,'N'\)<>'Y'/, '中止单不提示')
  // 总结论=不合格 或 明细不良数量>0
  assert.match(NOTICE, /"不合格"\.equals\(nz\(r\.get\("concl"\)\)\)/, '总结论=不合格也要提示')
  // 制程列名是 不良数量(不是 不合格数量)
  assert.match(NOTICE, /"不良数量"/, '出货检验(功能)的不良列名是 不良数量')
  // 处理单号:功能→qc_bhc / 表观→qc_bhc_cp
  assert.match(NOTICE, /"QC_BHC", "qc_bhc"/)
  assert.match(NOTICE, /"QC_BHCP", "qc_bhc_cp"/)
  // 查询失败不能把报工上下文打挂
  assert.match(NOTICE, /catch \(RuntimeException e\)/, '老库缺表/缺列要吞掉')
})

test('② 手机页:扫码/查完工单后弹一次确认框,文案问「是否继续生产」', () => {
  assert.match(MOBILE, /ngItems\.value = Array\.isArray\(data\.质检不合格\) \? data\.质检不合格 : \[\]/,
    '手机报工页必须接收后端下发的质检不合格')
  assert.match(MOBILE, /ngDlg\.value\.visible = true/, '扫码/查完工单后要弹确认框')
  assert.match(MOBILE, /ngWarned\.has\(wkey\)/, '同一工单行只弹一次,报工后刷新不再打扰')
  assert.match(MOBILE, /是否继续生产？系统不阻断报工/, '弹窗要明确「是否继续生产」+ 不阻断')
  assert.match(MOBILE, /继续报工/, '必须给「继续报工」按钮')
  assert.match(MOBILE, /先不报，返回查看/, '必须给「先不报」按钮')
  // 常驻提示条(关掉弹窗后页面里仍能看到)
  assert.match(MOBILE, /v-if="wo && ngItems\.length" class="mp-ng"/, '页面要有常驻品质提示条')
})

test('③ 只提示不阻断:提交路径没有因质检不合格提前返回/拦截', () => {
  const submit = MOBILE.slice(MOBILE.indexOf('async function submit()'))
  const head = submit.slice(0, submit.indexOf('try {'))
  assert.ok(!/ngItems|ngWarned|质检不合格/.test(head), '提交前的校验里不得因质检不合格提前 return')
  // 后端报工闸门也不看这个字段(它只在 context 里出现)
  assert.ok(!/QcNgNotice/.test(readFileSync(new URL('../../../../backend/src/main/java/com/yinjia/mes/service/WoReportService.java', import.meta.url), 'utf8')),
    '报工闸门不得引用 QcNgNotice(否则就变成拦截了)')
})

test('④ 新增文案都有 en 译名', () => {
  for (const key of ['品质提示', '品质提示：出货检验判定不合格', '继续报工', '先不报，返回查看',
    '是否继续生产？系统不阻断报工；不良品请按不合格品处理单处理。',
    '系统不阻断报工：确认继续生产后照常提交，不良品按不合格品处理单处理。']) {
    assert.ok(EN.includes(`'${key}'`), `en.js 缺译名:${key}`)
  }
})
