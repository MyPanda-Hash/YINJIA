/**
 * 外部开发样品单取号契约。姓名转换和号池行为另见 tools/verify/SampleDocNoTest.java。
 *   例：张莉 → ZL2026122401
 *
 * 非开发样品在流水前加 F，独立计数。
 * 后端没有单测基建，这里用源码断言把契约钉住（同 datarecAuditor.test.js 的做法）：
 *   · 面板白名单只有两种外部样品单，多一个就会悄悄改掉别的单的编号规则；
 *   · 新建的两个取号点都必须走 nextDocNoFor（漏一处就会出现"新增出来的号还是 SPW-"）；
 *   · 序号两位补零、号池按「lb=前缀 / ny=当天」留痕（与历史 yyyy-MM 行隔离）；
 *   · 新建表单的预览、正式建单、复制新单共用同一规则。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const btn = readFileSync(new URL('../../../../backend/src/main/java/com/yinjia/mes/service/ButtonService.java', import.meta.url), 'utf8')
const no = readFileSync(new URL('../../../../backend/src/main/java/com/yinjia/mes/service/FormNoService.java', import.meta.url), 'utf8')
const facade = readFileSync(new URL('../../../../backend/src/main/java/com/yinjia/mes/service/PanelFacade.java', import.meta.url), 'utf8')

test('仅两种外部样品申请单使用姓名日期流水', () => {
  const m = btn.match(/USER_DAY_SEQ_PANELS\s*=\s*java\.util\.Set\.of\(([^)]*)\)/)
  assert.ok(m, '缺 USER_DAY_SEQ_PANELS 常量')
  const codes = [...m[1].matchAll(/"([A-Z0-9_]+)"/g)].map((x) => x[1])
  assert.deepEqual(codes, ['RD_SAMPLE_EXT', 'RD_SAMPLE_ND'])
})

test('新建取号两处都走 nextDocNoFor（漏一处就会出现旧格式号）', () => {
  const direct = (btn.match(/no = nextDocNoFor\(def, user\);/g) || []).length
  assert.ok(direct >= 2, `新建取号点应≥2 处，实测 ${direct}`)
  assert.doesNotMatch(btn, /no = formNoService\.next\(def\.prefix\(\), user\);/, '不得再有裸调 formNoService.next 的新建取号')
})

test('姓名拼音首字母 + yyyyMMdd + 至少两位序号，号池保留原登录账号', () => {
  assert.match(no, /private static final DateTimeFormatter DAY_FMT = DateTimeFormatter\.ofPattern\("yyyy-MM-dd"\)/)
  assert.match(no, /SELECT real_name FROM yj_user WHERE username = \?/)
  assert.ok(no.includes('String base = initials + day.replace("-", "") + (nonDev ? "F" : "");'))
  assert.ok(no.includes('String no = base + String.format(Locale.ROOT, "%02d", seq++);'))
  // 号池 ny 存当天日期段 ⇒ 与历史 yyyy-MM 行天然隔离
  assert.match(no, /INSERT INTO s_allno \(comm, dh, lb, ny, asp_user1, asp_time1, asp_cancel\)[\s\S]{0,120}"0", no, prefix, day, user\)/)
})

test('取号基准与占用判重沿用既有机制（防 2026-10-19 重号事故复发）', () => {
  const at = no.indexOf('private String nextFreeUserDay')
  const seg = no.slice(at, no.indexOf('private int maxPoolUserDaySeq', at))
  assert.ok(seg.includes('String legacyBase = initials + "-" + day + "-";'))
  assert.ok(seg.includes('Math.max(maxUserDaySeq(prefix, base), nonDev ? 0 : maxUserDaySeq(prefix, legacyBase)) + 1'), '接续新旧格式中最大的流水号')
  assert.match(seg, /maxPoolUserDaySeq/, '要参考号池末号')
  assert.match(seg, /maxDocUserDaySeq/, '要参考业务表最大号')
  assert.match(seg, /taken\(no, prefix\)/, '逐号判重必须复用 taken()')
})

test('保存与复制在取号前获取同一 SQL Server 事务锁，预览不占用号池', () => {
  assert.equal(btn.match(/USER_DAY_SEQ_PANELS\.contains\(def\.code\(\)\)\) lockRdNumbers\(def\.code\(\)\)/g)?.length, 2)
  assert.match(btn, /String newNo = nextDocNoFor\(def, user\)/)
  assert.match(btn, /formNoService\.nextUserDay\(def\.prefix\(\), user, "RD_SAMPLE_ND"\.equals\(def\.code\(\)\)\)/)
  assert.match(facade, /buttonService\.previewDocNo\(def\)/, 'PanelFacade 预览要走 previewDocNo')
  assert.match(btn, /public String previewDocNo\(PanelRegistry\.PanelDef def\)/, '缺 previewDocNo')
  assert.match(btn, /formNoService\.previewUserDay\(def\.prefix\(\), user, "RD_SAMPLE_ND"\.equals\(def\.code\(\)\)\)/, '预览也要按新规则')
})
