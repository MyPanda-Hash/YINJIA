/**
 * routeUsageGuard.test.js —— 「在用工艺路线不许改工序」的护栏(2026-12-04)
 *
 * 用户口径(原话):「他妈的这个工序问题不就是因为修改了已有的工序导致出现的吗?能不能让他
 *   已经在使用的工序不能修改啊,不然之后只要修改工序就出现这个问题」。
 * 背景:2026-12-02 给全部 5 条路线加了首道「投料」,存量工单按旧路线生成的台账没有那道
 *   ⇒ 463 张在制单手机端一道都报不了(见 tools/archive/_mob-report-route-ops-20261204/)。
 * 根治:路线一旦还有**未完工**工单在用,工序(增删/排序/换算率/工序名)一律不许改。
 *
 * 护栏(这四处任一处被改回去,本测试就红):
 *  ① 后端有唯一判据类 RouteUsage(在用张数 / 点名 / 工序指纹);
 *  ② 保存:工序指纹变了 + 路线在用 ⇒ 拦(只改表头/备注放行);
 *  ③ 弃审、作废/删除:路线在用 ⇒ 拦;
 *  ④ 明细行取值必须**按标签**(计划数量换算率 / 工序序列)——按列名读会把"没改"误判成"改了"。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..')
const read = (p) => readFileSync(resolve(root, p), 'utf8').replace(/\r\n/g, '\n')

const usage = read('backend/src/main/java/com/yinjia/mes/service/RouteUsage.java')
const button = read('backend/src/main/java/com/yinjia/mes/service/ButtonService.java')

test('① RouteUsage:在用 = 未作废 + 未结案 + 未生产完工', () => {
  assert.match(usage, /public static int activeCount\(JdbcTemplate jdbc, String route\)/)
  assert.match(usage, /public static List<Row> activeRows\(JdbcTemplate jdbc, String route, int limit\)/)
  assert.match(usage, /public static List<String> signature\(/)
  assert.match(usage, /PlangClose\.notClosed\("p"\)/, '结案口径必须与全库同源(PlangClose)')
  assert.match(usage, /ISNULL\(p\.\[完工状态\],N''\)<>N'生产完工'/)
})

test('② 保存:工序指纹变了且在用 ⇒ 拦;没变 ⇒ 放行', () => {
  assert.match(button, /if \("ROUTE"\.equals\(def\.code\(\)\)\) ensureRouteProcessesMutable\(no, body, items, def\)/)
  assert.match(button, /if \(before\.equals\(after\)\) return;/, '工序没改(只改表头/备注)必须放行')
  assert.match(button, /int n = RouteUsage\.activeCount\(jdbc, route\);\s*\n\s*if \(n <= 0\) return;/, '没在用的路线可以随便改')
  assert.match(button, /不能修改工序\(增删\/排序\/换算率\)/)
})

test('③ 弃审 / 作废:在用就拦', () => {
  assert.match(button, /if \("ROUTE"\.equals\(def\.code\(\)\)\) ensureRouteNotInUse\(no, "弃审\(修改\)"\)/)
  assert.match(button, /if \("ROUTE"\.equals\(def\.code\(\)\)\) ensureRouteNotInUse\(no, "作废\/删除"\)/)
  assert.match(button, /正在被 " \+ n \+ " 张未完工工单使用/)
})

test('④ 明细行按标签取值(计划数量换算率 / 工序序列),不能只读列名', () => {
  assert.match(button, /def\.byLabel\("计划数量换算率"\)/, '换算率在 yj_field 的标签是「计划数量换算率」')
  assert.match(button, /def\.byLabel\("工序序列"\)/, '加工顺序在 yj_field 的标签是「工序序列」')
  assert.match(button, /private static Object pick\(Map<String, Object> row, String label, String col\)/)
})
