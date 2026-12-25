/**
 * mobileReportRouteOps.test.js —— 手机端「工序报工」按**工艺路线**列工序的护栏(2026-12-04)
 *
 * 用户口径(原话):「手机端中的工序报工的**所选工序**要能根据修改的工序…对应进行实现;
 *   当前存在**四个工序就无法进行报工处理了**」。
 * 现场事实:`GD-2026-11-0038`(GY-CB-STD)路线已是 **投料→成型→切炭→组装**(4 道),
 *   而存量工单的预排台账 `wo_process_line` 是排产当时生成的、**没有「投料」行**(全库 463 行在制都这样)
 *   ⇒ 页面只按台账列工序:投料根本选不到;按量流转下「成型」的可加工量 = 投料已审报工 = 0
 *   ⇒ 三张卡全是「可报 0」,4 道的路线彻底报不了工。
 *
 * 修法(护栏对应):
 *  ① {@code WorkReportController.context} 的工序清单**以工艺路线为准**({@code ProcessFlow.routeSteps}),
 *     台账只在有行时补「计划生产线/状态」;路线里有、台账没有的那道给 `无台账=true`,照常可报工;
 *  ② {@code ProcessFlow.routeSteps} 在路线查不到明细时返回**空表**(不拿 DEFAULT_OPS 凑五道),
 *     老单(没路线)仍走原来的台账口径;
 *  ③ 前端 4 道及以上按两列排:手机上三列会把「可报 X 可加工量 Y」挤成两行、第 4 张被拉成整行。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
// 源码在 Windows 上是 CRLF;断言里有跨行的片段,统一归一成 LF 再比(否则 `.mp-op {\n  flex` 永远匹配不上)
const read = (p) => readFileSync(resolve(root, p), 'utf8').replace(/\r\n/g, '\n')

const ctrl = read('backend/src/main/java/com/yinjia/mes/controller/WorkReportController.java')
const flow = read('backend/src/main/java/com/yinjia/mes/service/ProcessFlow.java')
const vue = read('frontend/src/views/mobile/MobileReport.vue')

test('① 报工上下文按工艺路线列工序,台账只补线别/状态', () => {
  assert.match(ctrl, /ProcessFlow\.routeSteps\(jdbc, no, rowId, rowPlSl/, '工序清单必须来自 routeSteps(路线)')
  assert.match(ctrl, /m\.put\("无台账", lg == null\)/, '路线里有、台账没有的那道要打「无台账」标记')
  // 路线查不到明细 ⇒ 退回台账口径(老单行为不变),不能凭空拿 DEFAULT_OPS 凑
  assert.match(ctrl, /if \(!flow\.isEmpty\(\)\) \{[\s\S]*?\} else \{[\s\S]*?ProcessFlow\.steps\(jdbc, no, rowId, rowPlSl/)
  // 每道都下发「可加工量/剩余可报」,前端据此定默认数量(与报工闸门同源)
  assert.match(ctrl, /m\.put\("可加工量", round4\(avail\)\)/)
  assert.match(ctrl, /step\.reportLimit\(first, plan, percent\)/)
  assert.match(ctrl, /m\.put\("报工上限", limit\)/)
  assert.match(ctrl, /m\.put\("剩余可报", round4\(Math\.max\(limit - approved, 0\)\)\)/)
})

test('② ProcessFlow.routeSteps 不做 DEFAULT_OPS 兜底', () => {
  assert.match(flow, /public static List<Step> routeSteps\(JdbcTemplate/, '必须有 routeSteps 入口')
  assert.match(flow, /routeLinesOnly\(jdbc, route\)/, 'routeSteps 取数只能走 routeLinesOnly(不兜底)')
  // routeSteps 只读实际路线，steps 遇到缺路线的旧单只允许用本行台账，不虚构工序。
  assert.match(flow, /routeLinesOnly\(jdbc, route\), false\)/)
  assert.match(flow, /if \(rls\.isEmpty\(\) && !allowLedger\) return new ArrayList/)
  assert.match(flow, /for \(String op : ledger\.keySet\(\)\)/)
  assert.doesNotMatch(flow, /for \(String op : DEFAULT_OPS\)/)
})

test('③ 前端工序卡:4 道及以上按两列排', () => {
  assert.match(vue, /:class="\{ 'mp-ops--many': ops\.length > 3 \}"/, '模板要按道数挂两列类')
  assert.ok(vue.includes('\n.mp-ops--many .mp-op { flex: 1 1 calc(50% - 4px); min-width: 0; }'), '两列规则必须存在')
  // 三道及以下的排版不动
  assert.ok(vue.includes('\n.mp-op {\n  flex: 1 1 96px; min-width: 96px;'), '三道及以下仍是原 flex 规则')
  // 两列后卡片只有 ~145px，保留完整标签，超长数值允许换行。
  assert.ok(vue.includes('<span class="mp-op-lb">{{ tt(\'可报\') }}</span>'), '「可报」标签必须是独立 span')
  assert.ok(vue.includes('\n.mp-op-lb { word-break: keep-all; }'), '标签不可拆字')
  assert.match(vue, /<b class="mp-op-done">{{ fmt\(op\.已报工\) }}<\/b>/)
  assert.match(vue, /v-if="selectedCap && !selectedCap\.isFirst" class="mp-upstream"[\s\S]*?fmt\(selectedCap\.prevReported\)/)
})

test('④ 工序清单仍取后端下发的「工序台账」(不在前端另算一套)', () => {
  assert.match(vue, /ops\.value = Array\.isArray\(data\.工序台账\)/, '页面只渲染后端下发的工序台账')
})
