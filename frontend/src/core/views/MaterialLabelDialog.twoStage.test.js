import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

/**
 * MaterialLabelDialog.twoStage.test.js — 钉住「打印材料码」**两段式打码**(2026-12-02)
 *
 * 用户原话(图一/图二 + 追问答复):
 *   「生产日期自动当天填充,打印材料码不提供填写批次号」
 *   「上下调换,打印批次号现在是手动填」
 *   「二维码不带批次号,批次号由生单来决定就行。等后面对着生单重新打印,再带批次号。
 *     就是供应商打印一次,采购订单生单后再打印一次。我希望在打印上可以看到这个流程。」
 *
 * 拆成 4 条可钉的口径:
 *   ① 弹窗**没有**批次号输入(前面 prodDate.test.js 已钉),这里钉"两段式流程说明"在界面上看得见;
 *   ② 卡面「生产日期」在「批次」**上面**(prodDateFirst),批次那一栏留空手写;
 *   ③ 这一趟登记/提示里**不出现**「批次号 <空>」这种半截话,而是明说"待生单确定";
 *   ④ 「已打印记录」里批次为空 ⇒ 显示「未定（生单后确定）」,生单补打那张才带号 —— 流程一眼可见。
 */
const src = readFileSync(new URL('./MaterialLabelDialog.vue', import.meta.url), 'utf8')

/** 模板部分(到 </el-dialog> 为止 —— ⚠ 不能用 indexOf('</template>'),第一个命中是列插槽的收尾标签,
 *  那样会把后面「已打印记录」整块切掉,断言就成了假绿/假红)。去掉注释,免得注释里的中文误判。 */
const tplRaw = src.slice(src.indexOf('<template>'), src.indexOf('</el-dialog>'))
const tpl = tplRaw.replace(/<!--[\s\S]*?-->/g, '')

test('① 界面上看得见「两段式」:① 供应商先打 ② 生单后补打,两句都走 tt()', () => {
  assert.ok(tpl.includes('class="mlq-stage"'), '应有两段式提示条 .mlq-stage')
  assert.ok(tpl.includes("tt('① 本次打印（供应商）：卡面「批次」留空手写，二维码不带批次号')"),
    '第 ① 句(供应商先打,批次手写、二维码不带批次)必须在界面上')
  assert.ok(tpl.includes("tt('② 生单后回到这里，在「已生单可补打」里按生单定的批次号再打一次（卡面与二维码就带批次号）')"),
    '第 ② 句(生单后补打才带批次)必须在界面上')
  // 顺序:① 在上、② 在下(按绑定顺序断言,避免"读起来反了")
  assert.ok(tpl.indexOf('① 本次打印') < tpl.indexOf('② 生单后回到这里'), '① 必须在 ② 之前')
})

test('② 出纸走 prodDateFirst:卡面「生产日期」排在「批次」上面(用户口径「上下调换」)', () => {
  assert.ok(/const printProductCards = \(rows, opts\) =>\s*engine\.printProductCards\(rows, \{ prodDateFirst: true/.test(src),
    '本弹窗出纸必须传 prodDateFirst:true')
  // 打印与重打都走这个包装(重打同版式)
  assert.ok(/await printProductCards\(cardsOf\(res\)/.test(src), '打印/重打都应走包了 prodDateFirst 的 printProductCards')
})

test('② cardsOf:批次取自服务端回的 批次号(空 ⇒ 卡面留空手写线)', () => {
  const start = src.indexOf('function cardsOf(')
  const body = src.slice(start, src.indexOf('\n}', start) + 2)
  assert.ok(/批次:\s*res\['批次号'\]/.test(body), '卡面批次取 res[\'批次号\'](这一趟为空)')
  // 不允许再写死成"公式号"或读输入框
  assert.ok(!/批次:\s*batchNo/.test(body), '卡面批次不得再取顶部输入框(该输入框已删)')
})

test('③ 成功提示:批次为空时不许留半截「批次号 」,要明说待生单确定', () => {
  const confirmIdx = src.indexOf('async function confirm()')
  const body = src.slice(confirmIdx, src.indexOf('\n}', src.indexOf('await load()', confirmIdx)) + 2)
  assert.ok(body.includes("tt('批次号待生单确定')"), '批次空的提示要走「批次号待生单确定」')
  assert.ok(/res\['批次号'\] \?/.test(body), '提示尾巴按批次空/非空两分支拼,不能无条件印「批次号」')
})

test('④ 已打印记录:批次为空显示「未定（生单后确定）」', () => {
  assert.ok(/v-if="row\['批次号'\]"/.test(tpl), '记录表的批次号列要按有无分支')
  assert.ok(tpl.includes("tt('未定（生单后确定）')"), '空批次要显示「未定（生单后确定）」')
  // 同表仍有「用途」列(待生单 / 已生单补登)⇒ 两段式的阶段就靠它 + 批次号一起看
  assert.ok(tpl.includes("tt(row['补登'] ? '已生单补登' : '待生单')"), '用途列(阶段)必须保留')
})
