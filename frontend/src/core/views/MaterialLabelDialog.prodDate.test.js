import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

/**
 * MaterialLabelDialog.prodDate.test.js — 钉住「打印材料码」弹窗的**生产日期**链路
 *
 * 2026-10-23 用户原话:「采购订单的打印材料码界面需要在批次号后面加个生产日期,进行填写,
 *            填写后可以打印的材料码会加上生产日期」。
 * 2026-12-02 改口径(图一「生产日期自动当天填充,打印材料码不提供填写批次号」):
 *   · 批次号输入框**撤掉**了 ⇒ "在批次号后面"这条位置断言作废,改成"日期框在 mlq-bar 里、是唯一输入位";
 *   · 生产日期**默认当天**(服务端 prefill,前端再兜一个本地当天),不再"默认空由人工填"。
 *
 * 这条需求的链路仍有 4 个环节,任何一环丢掉都会表现为「填了但纸上看不见」:
 *   ① 界面:日期框(值格式 YYYY-MM-DD 字符串,不是 Date 对象)、走 tt()、没有批次号输入;
 *   ② 提交:confirm() 把 prodDate 一起发给接口(puLabelPrint 的 body),批次号恒空;
 *   ③ 出纸:cardsOf() 把**服务端回读**的 `生产日期` 灌进卡面字段(不取输入框值);
 *   ④ 重打:同一条 cardsOf 路径 ⇒ 重打也带日期。
 *
 * 本测按源码钉住这 4 处(与 recordSheetConfigs.*.test.js 同款做法:读源码断言,不起浏览器)。
 */
const src = readFileSync(new URL('./MaterialLabelDialog.vue', import.meta.url), 'utf8')

/** 取模板里顶部信息条(mlq-bar 到两段式提示条之前)的片段 */
const barIdx = src.indexOf('<div class="mlq-bar">')
const stageIdx = src.indexOf('<div class="mlq-stage">')
const barBlock = src.slice(barIdx, stageIdx)

/** 取 script 里 cardsOf 函数体 */
const cardsOfStart = src.indexOf('function cardsOf(')
const cardsOfBody = src.slice(cardsOfStart, src.indexOf('\n}', cardsOfStart) + 2)

test('① 界面:日期框在 mlq-bar 里,且不再有批次号输入(2026-12-02 口径)', () => {
  assert.ok(barIdx > 0, '应找到 .mlq-bar')
  assert.ok(src.indexOf('mlq-prod-inp') > 0, '生产日期日期框(.mlq-prod-inp)应在 mlq-bar 里')
  assert.ok(barBlock.includes('mlq-prod-inp'), '日期框属于顶部信息条')
  assert.ok(barBlock.includes("tt('生产日期')"), '日期框标签走 tt(多语言)')
  assert.ok(/value-format="YYYY-MM-DD"/.test(barBlock), '日期值必须是 YYYY-MM-DD 字符串(与后端 parseDate 同口径)')
  // 批次号输入框已撤(用户口径「打印材料码不提供填写批次号」):连 ref/样式一起,不能再留半截
  // ⚠ 只查模板:样式注释里还留着一句"原来的 .mlq-batch/.mlq-batch-inp 一并删除"的说明
  const tplOnly = src.slice(src.indexOf('<template>'), src.indexOf('</el-dialog>'))
  assert.ok(!tplOnly.includes('mlq-batch-inp'), '批次号输入框(.mlq-batch-inp)应已从模板移除')
  assert.ok(!/const batchNo = ref/.test(src), 'batchNo 这个 ref 应已移除(批次由生单定号)')
  assert.ok(!/请填写批次号/.test(src), '不该再拦「请填写批次号」')
})

test('① 界面:占位词走 tt(禁止裸写中文)', () => {
  assert.ok(/mlq-prod-inp[\s\S]{0,400}:placeholder="tt\('选择日期'\)"/.test(barBlock),
    '日期框 placeholder 必须是 tt(\'选择日期\')')
})

test('② 提交:confirm 把 prodDate 一起发给 puLabelPrint,批次号恒空', () => {
  const confirmIdx = src.indexOf('async function confirm()')
  const confirmBody = src.slice(confirmIdx, src.indexOf('\n}', src.indexOf('await load()', confirmIdx)) + 2)
  assert.ok(/prodDate:\s*String\(prodDate\.value/.test(confirmBody),
    'confirm 的 body 必须带 prodDate(= 日期框当前值)')
  assert.ok(/batchNo:\s*''/.test(confirmBody), '批次号恒传空串(2026-12-02:由生单定号)')
  assert.ok(confirmBody.includes('puLabelPrint({'), '仍走 engine.puLabelPrint')
})

test('③ 出纸:cardsOf 用**服务端回读**的 生产日期,不读取输入框', () => {
  assert.ok(cardsOfStart > 0, '应找到 cardsOf')
  assert.ok(/res\['生产日期'\]/.test(cardsOfBody), 'date 取自 res[\'生产日期\'](先落库再出纸)')
  assert.ok(/生产日期:\s*date/.test(cardsOfBody), '卡面字段 生产日期 填 date')
  assert.ok(!/prodDate\.value/.test(cardsOfBody), 'cardsOf 不得直接读输入框(纸上的日期必须是库里那个)')
})

test('④ 重打与打印共用 cardsOf(重打也带生产日期)', () => {
  const reprintIdx = src.indexOf('async function doReprint(')
  const reprintBody = src.slice(reprintIdx, src.indexOf('\n}', src.indexOf('await load()', reprintIdx)) + 2)
  assert.ok(reprintBody.includes('cardsOf(res)'), '重打必须走同一个 cardsOf')
})

test('记录表:已打印记录有「生产日期」列', () => {
  assert.ok(/prop="生产日期"\s+:label="tt\('生产日期'\)"/.test(src),
    '「已打印记录」表要有 生产日期 列(可反查这张纸上的日期)')
})

test('进入弹窗时生产日期默认**当天**(服务端 prefill,拿不到再前端兜一个)', () => {
  const loadIdx = src.indexOf('async function load()')
  const loadBody = src.slice(loadIdx, src.indexOf('async function', loadIdx + 10))
  assert.ok(/prodDate\.value\s*=\s*String\(data\.value\?\.\['生产日期'\]\s*\|\|\s*todayStr\(\)\)/.test(loadBody),
    'load() 必须重置 prodDate,且服务端空值时回退本地当天')
  assert.ok(/function todayStr\(\)/.test(src), '应有本地当天兜底 todayStr()(不能用 toISOString 的 UTC 日期)')
  assert.ok(!/toISOString\(\)/.test(src), '不得用 toISOString 取日期(UTC 会差一天)')
})
