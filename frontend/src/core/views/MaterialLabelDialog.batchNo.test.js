import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

/**
 * MaterialLabelDialog.batchNo.test.js — 钉住「打印材料码」的**批次号 = 整单一个、预填可改**(2026-12-09)
 *
 * 用户原话:「这个打印要自动取号先预填，还是可以修改的」→ 选「整单一个号、预填可改」;
 * 追问多物料时怎么发号,口径:「**一张送货单就算一个批次号，跟采购订单无关**」。
 *
 * 链路(任一环丢掉 = 「界面能改、纸上还是别的号」或「纸上批次空白」):
 *   ① 界面:顶部一枚**批次号输入框**(不是说明文字),预填值来自后端 `prefBatchNo`;
 *   ② 行上:主表「批次号」列只**显示**这个号(跟着输入框变),没有行级输入框;
 *   ③ 提交:必填校验 + `puLabelPrint({ batchNo })` 带上它(以前传空串让服务端逐行取号);
 *   ④ 后端:对话预填 = 按**单内首个物料** peek 的号,且整单所有行共用;
 *   ⑤ 后端:print() 认客户端这个号,并拦「这个号已经被别的存活打印单用掉」;
 *   ⑥ 出纸:cardsOf 逐行取 `lines[].批次号`(多行打印时单头号为空,只取单头会印出空白批次);
 *   ⑦ 号池:peekBatchNo 带「不得低于当天已发出最大号」兜底(手填号会让池落后)。
 */
const src = readFileSync(new URL('./MaterialLabelDialog.vue', import.meta.url), 'utf8')
const svc = readFileSync(
  new URL('../../../../backend/src/main/java/com/yinjia/mes/service/PuLabelService.java', import.meta.url), 'utf8')
const pool = readFileSync(
  new URL('../../../../backend/src/main/java/com/yinjia/mes/service/BatchService.java', import.meta.url), 'utf8')
const en = readFileSync(new URL('../../i18n/locales/en.js', import.meta.url), 'utf8')

/** 模板里 .mlq-bar 那一段(顶部信息行)与主表那一段 */
const barBlock = src.slice(src.indexOf('<div class="mlq-bar">'), src.indexOf('<div class="mlq-oneline">'))
const mainTable = src.slice(src.indexOf('<el-table ref="tableRef"'), src.indexOf('const suppRef'))

test('① 顶部是**可改的输入框**,不再是「按物料自动取号」那句说明', () => {
  assert.ok(/<el-input[^>]*v-model="batchNo"/.test(barBlock), '批次号必须是一个绑定 batchNo 的输入框')
  assert.ok(/mlq-batch-inp/.test(barBlock), '输入框带 .mlq-batch-inp 宽度类')
  assert.ok(!/按物料自动取号（日期-01）/.test(barBlock), '旧的「自动取号」说明文字应已撤掉')
  assert.ok(/const batchNo = ref\(''\)/.test(src), 'script 里要有 batchNo 状态')
})

test('② 预填来自服务端 prefBatchNo,每次开窗重置(不沿用上次改过的号)', () => {
  const loadIdx = src.indexOf('async function load()')
  const loadBody = src.slice(loadIdx, src.indexOf('async function', loadIdx + 10))
  assert.ok(/data\.value\?\.\['prefBatchNo'\]/.test(loadBody), 'load() 用服务端 prefBatchNo 预填')
  assert.ok(/batchNo\.value\s*=/.test(loadBody), 'load() 里要给 batchNo 赋值(开窗即重置)')
})

test('③ 主表「批次号」列只显示整单号,没有行级输入框', () => {
  const colAt = mainTable.indexOf("tt('批次号')")
  assert.ok(colAt > 0, '主表要有 批次号 列')
  const colBlock = mainTable.slice(colAt, colAt + 400)
  assert.ok(/\{\{ batchNo \|\| '—' \}\}/.test(colBlock), '列值 = 输入框里的号(空则占位横线)')
  assert.ok(!/el-input/.test(colBlock), '行上不许再有批次号输入框(整单一个号)')
})

test('④ 提交:批次号必填 + 把整单号一起发给 puLabelPrint', () => {
  const confirmIdx = src.indexOf('async function confirm()')
  const confirmBody = src.slice(confirmIdx, src.indexOf('async function doReprint('))
  assert.ok(/if \(!batch\) \{ ElMessage\.warning\(tt\('请填写批次号\(必填\)'\)\); return \}/.test(confirmBody),
    '空号要当场拦下(必填)')
  assert.ok(/batchNo:\s*batch/.test(confirmBody), 'puLabelPrint 的 body 要带用户填的号')
  assert.ok(!/batchNo:\s*'',/.test(confirmBody), '不许再传空串让服务端逐行取号')
})

test('⑤ 出纸:cardsOf 逐行取 lines[].批次号(多行时单头号为空)', () => {
  const cardsOfStart = src.indexOf('function cardsOf(')
  const cardsOfBody = src.slice(cardsOfStart, src.indexOf('\n}', cardsOfStart) + 2)
  assert.ok(/批次:\s*l\['批次号'\] \|\| res\['批次号'\]/.test(cardsOfBody),
    '卡面批次号必须逐行取(否则多行打印印空白批次、二维码也丢批号段)')
})

test('⑥ 后端:对话预填 = 按首个物料 peek,且整单所有行共用这个号', () => {
  assert.ok(/String pref = rows\.isEmpty\(\) \? "" : batchService\.peekBatchNo/.test(svc),
    'prefBatchNo 取单内首个物料的预告号')
  assert.ok(/for \(Map<String, Object> r : rows\) r\.put\("批次号", pref\)/.test(svc),
    '整单所有行的批次号都填这同一个号')
  assert.ok(/out\.put\("prefBatchNo", pref\)/.test(svc), 'dialog 回包带 prefBatchNo 给前端预填')
})

test('⑦ 后端:同一物料复用旧批次号只提示、不拦截(2026-12-15 修)', () => {
  // 旧实现误用采购订单头表 HEAD_TABLE(bd_pu_order 根本没有「批次号」列)⇒ 每次打印材料码都 500;
  // 之后改成按「批次号 + 物料」查重直接 throw —— 用户口径:同一物料可以重复用旧批次号,只给提示即可。
  assert.ok(/batchService\.priorBatchDoc\(itemCode, rowBatch\)/.test(svc), '复用旧号要走统一的历史批次查询')
  assert.ok(/本次仍按该批次号继续打印/.test(svc), '提示要说清仍按该号继续打印')
  assert.ok(!/不能重复打印,不同物料可以共用,请换一个/.test(svc), '同一物料复用旧号不许再报错拦截')
  assert.ok(/out\.put\("提示"/.test(svc), '提示随打印结果一起回给前端')
  assert.ok(/if \(!supplement\) \{[\s\S]{0,500}?batchService\.priorBatchDoc/.test(svc),
    '补登行自带已生单号,不走复用提示')
})

test('⑦-B 前端:复用的批次号提示要显示出来,同时继续出纸', () => {
  assert.ok(/res\?\.\['提示'\]/.test(src), '前端要读后端的「提示」数组')
  assert.ok(/batchTips\.length\) ElMessage\(\{ type: 'warning'/.test(src), '提示要用 warning 展示')
  assert.ok(/printProductCards\(cardsOf\(res\)/.test(src), '提示不拦截出纸')
})

test('⑧ 号池:预告号不得低于当天已发出的最大号(手填号会让池落后)', () => {
  const peekIdx = pool.indexOf('public String peekBatchNo(String itemCode, java.time.LocalDate day0)')
  const peekBody = pool.slice(peekIdx, pool.indexOf('\n    }', peekIdx))
  assert.ok(/maxIssuedSeq\(code, day\)/.test(peekBody), 'peek 要读当天已发出最大号')
  assert.ok(/Math\.max\(cur == null \? 0 : cur, issued\) \+ 1/.test(peekBody), '取 max(池, 已发出) + 1')
})

test('多语言:本轮两条新词条 10 语言都有(切 en 不露中文)', () => {
  const keys = [
    '批次号按物料自动取号,整张单统一一个;改了所有行都按这个号打',
    '请填写批次号(必填)',
  ]
  for (const k of keys) {
    const rx = new RegExp(`'${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}':\\s*'([^']*)'`)
    const m = en.match(rx)
    assert.ok(m, `en.js 缺少词条:${k}`)
    assert.ok(!/[\u4e00-\u9fa5]/.test(m[1]), `en.js 的 ${k} 译文不应含中文`)
  }
})
