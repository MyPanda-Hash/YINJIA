/**
 * batchNoSeqRule.test.js —— 批次号取号/回收的钉子(2026-12-15 第二轮用户口径)
 *
 * 【用户原话】
 *   「现在的材料码打印是一次打印带一个批次号+编号,作废后编号回收,但是**如果有更后置位的编号,
 *    如回收了03,但是已经有04了,批次号只能在04上增加**」
 *
 * 【要钉住的三件事】
 *   ① 回收**只退最后一个号**:号池当前流水 == 被作废的号 才退;否则不退(false);
 *   ② 取号**不得低于该物料当天已发出过的最大号**(回收/手改号池都不会发出重号):
 *      池=3、已发到 04 ⇒ 本次发 05;
 *   ③ 作废路径真的接上了回收(整张单软删后调 reclaimBatchNo),且回收失败不挡作废。
 *
 * 【为什么读源码钉】后端没有单测运行环境,按仓库既有做法(mergeGenerate.test.js 读 .java)断言关键片段。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const batch = readFileSync(
  new URL('../../../../backend/src/main/java/com/yinjia/mes/service/BatchService.java', import.meta.url), 'utf8')
const label = readFileSync(
  new URL('../../../../backend/src/main/java/com/yinjia/mes/service/PuLabelService.java', import.meta.url), 'utf8')

test('① 回收只退「该物料当天的最后一个号」,已有更大号就不退', () => {
  const at = batch.indexOf('public boolean reclaimBatchNo')
  assert.ok(at > 0, '缺 reclaimBatchNo')
  const body = batch.slice(at, at + 2400)
  assert.match(body, /if \(pool == null \|\| seq <= 0 \|\| seq != pool\) return false/, '号池流水 != 本号 ⇒ 不退池')
  assert.match(body, /SET 当前流水 = 当前流水 - 1/, '退池 = 号池 -1(下一个号复用它)')
  assert.match(body, /java\.time\.LocalDate\.parse\(no\.substring\(0, dash\), BATCH_DAY\)/, '号里的日期段决定池键')
  assert.match(body, /catch \(Exception bad\) \{\r?\n            return false;/, '老号(20260921 / WR-…)不参与回收')
})

test('② 取号永远不低于该物料当天已发出的最大号(回收03但已有04 ⇒ 下一个05)', () => {
  const at = batch.indexOf('public String nextBatchNo(String itemCode, java.time.LocalDate day0)')
  assert.ok(at > 0, '缺 nextBatchNo(带日期)')
  const body = batch.slice(at, batch.indexOf('public String peekBatchNo', at))
  assert.match(body, /int maxIssued = maxIssuedSeq\(code, day\)/, '取号时查"已发出最大号"')
  assert.match(body, /if \(seq <= maxIssued\) \{[\s\S]*?seq = maxIssued \+ 1;/, '落后于已发出的号 ⇒ 顺延到 max+1')
  assert.match(body, /当前流水 = \? WHERE 物料编码 = \? AND 日期 = \?[\s\S]*?当前流水 < \?/, '顺手把号池对齐(只向大改)')
  assert.match(body, /log\.warn\("\[batch-no\] 号池流水落后于已发出的号/, '越权修正要留痕')
  // 兜底取数:按物料 + 当天号形,作废行也算"发出过"
  const helper = batch.indexOf('private int maxIssuedSeq')
  assert.ok(helper > 0, '缺 maxIssuedSeq')
  const hb = batch.slice(helper, helper + 1600)
  assert.match(hb, /FROM bd_pu_label h JOIN bl_pu_label l ON l\.\[单据编号\] = h\.\[单据编号\]/, '号在头、物料在行')
  assert.match(hb, /ISNULL\(l\.\[物料编码\], N''\) = \? AND h\.\[批次号\] LIKE \?/, '按物料 + yyyyMMdd-% 取最大')
  assert.match(hb, /AND ISNULL\(h\.asp_cancel,'N'\) <> 'Y' AND ISNULL\(l\.asp_cancel,'N'\) <> 'Y'/,
    '只数存活行 —— 作废行算进去的话「作废回收」永远不生效')
})

test('③ 材料码作废接上回收:整张软删 → reclaimBatchNo,且失败不挡作废', () => {
  const at = label.indexOf('public Map<String, Object> voidDoc')
  assert.ok(at > 0, '缺 voidDoc')
  const body = label.slice(at, at + 2600)
  assert.match(body, /String itemCode = firstLine == null \? "" : str\(firstLine\.get\("物料编码"\)\)/,
    '回收要按物料认(批次号按物料各算各的)')
  assert.match(body, /batchService\.reclaimBatchNo\(itemCode, str\(row\.get\("batchNo"\)\)\)/, '作废后调回收')
  assert.match(body, /catch \(Exception e\) \{[\s\S]*?log\.warn\("\[pu-label\] 号池回收失败/, '回收失败只 warn,不影响作废')
  assert.match(body, /out\.put\("号已回收", reclaimed\)/, '把"有没有退池"回给前端')
  // 台账/已发出的号不动:不能顺带把 RECYCLE_ON_RELEASE 翻成 true
  assert.match(batch, /public static final boolean RECYCLE_ON_RELEASE = false;/, '台账"作废不回收"口径不变')
})
