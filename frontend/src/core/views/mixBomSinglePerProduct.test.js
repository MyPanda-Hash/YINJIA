/**
 * mixBomSinglePerProduct.test.js —— 混料物料清单「一个产品只有一张 + 最新配方覆盖」
 *
 * 【需求来源】用户 2026-12-04 口径(原话):
 *   「混料物料清单要是通过烧结工艺清单的成型配方回填的,现在要是一个物料有多个配方,
 *    按最新的配方来覆盖。混料物料清单只保留一个bom。烧结工艺清单保持现在不变。」
 *
 * 【定下来的口径】
 *   ① 定位键 = **产品编号**(不再带 烧结类型)⇒ 同一产品的 烧结工艺清单 / X烧结工艺清单 /
 *      多个版本号,只对应 **一张** 混料物料清单;
 *   ② 「最新」= **最近归档**那张配方:归档那一刻写的就是它;存量回填按
 *      `yj_doc_status.update_at` 倒序取每产品唯一一张(同刻退 版本号 → 单据编号);
 *   ③ 归档覆盖时顺手把同产品还留着的旧清单**作废**(只写状态位,行数据留档);
 *   ④ 烧结工艺清单本身(多版本多单据、审批流)**保持现在不变** —— 本次只动混料侧。
 *
 * 【为什么用源码断言】这是后端 Java 的取数/覆盖逻辑,真跑一遍要起 Spring + 造归档单 +
 *   走审批流,成本极高。断言钉住的是「定位键里别再塞 烧结类型」「回填别逐张贪最后一张」
 *   「取数端排序别再按烧结类型优先」这三件最容易被人顺手改回去的事。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (rel) => readFileSync(new URL(`../../../../backend/src/main/java/com/yinjia/mes/${rel}`, import.meta.url), 'utf8')
const sync = read('service/ProcBomArchiveSyncService.java')
const mixBom = read('service/MixBomService.java')

/** 取方法体(按大括号配对,避免切片截断) */
function methodBody(src, signature) {
  const at = src.indexOf(signature)
  assert.ok(at >= 0, `找不到 ${signature}`)
  let i = src.indexOf('{', at)
  assert.ok(i > 0, `${signature} 没有方法体`)
  let depth = 0
  for (let j = i; j < src.length; j++) {
    if (src[j] === '{') depth++
    else if (src[j] === '}') {
      depth--
      if (depth === 0) return src.slice(at, j + 1)
    }
  }
  return src.slice(at, at + 12000)
}

test('① 混料定位键 = 产品编号:目标清单的 SQL 不许再按 烧结类型 过滤', () => {
  const body = methodBody(sync, 'public Map<String, Object> syncSinterProc(')
  const at = body.indexOf('SELECT TOP 1 b.[单据编号]')
  assert.ok(at > 0, '找不到「定位目标清单」那条 SQL')
  const sql = body.slice(at, body.indexOf('prod);', at))
  assert.match(sql, /b\.\[产品编号\] = \?/, '定位必须按 产品编号')
  assert.ok(!/b\.\[烧结类型\]/.test(sql), '定位键里不许再出现 烧结类型(2026-12-04 起一个产品只有一张)')
  // 作废单不参与定位(照旧),否则会往废单里写
  assert.match(sql, /s\.canceled = 'Y'/, '被「删除单据」作废的清单不能当目标')
})

test('② 覆盖成功时把同产品多余旧清单作废(只写状态位,行数据留档)', () => {
  const body = methodBody(sync, 'public Map<String, Object> syncSinterProc(')
  assert.match(body, /cancelOtherMixDocs\s*\(/, '归档覆盖后要作废同产品其它清单')

  const cancel = methodBody(sync, 'private int cancelOtherMixDocs(')
  assert.match(cancel, /MERGE\s+yj_doc_status/i, '作废走 yj_doc_status(与面板「删除单据」同口径)')
  assert.match(cancel, /canceled = 'Y'/, '置 canceled=Y')
  assert.ok(!/DELETE\s+FROM\s+\[?bs_mix_bom\]?/i.test(cancel), '不许物理删行 —— 作废是软删留档')
})

test('③ 存量回填每产品只取「最新那张配方」,不逐张贪最后一张', () => {
  const body = methodBody(sync, 'public Map<String, Object> backfillArchived(')
  assert.match(body, /latestSinterByProduct\s*\(/, '回填要先按产品归组取最新')
  assert.ok(!/archivedDocs\(PANEL_X_SINTER\)/.test(body), '不许再按面板逐张回填烧结(顺序决定谁赢不是「最新」)')

  const latest = methodBody(sync, 'private Map<String, ProcDoc> latestSinterByProduct(')
  for (const p of ['PANEL_MOLD_PROC', 'PANEL_X_SINTER']) {
    assert.match(latest, new RegExp(p), `两种烧结都要参与比较(${p})`)
  }
  // 「最新」的第一判据 = 归档时间(yj_doc_status.update_at),不是版本号、更不是遍历顺序
  assert.match(latest, /baseProductCode/, '产品编号要先归一(带不带 -tb 是同一产品)')
  // 2026-12-08 起「取最新」抽成 pickLatest 与组装侧共用一份规则,不允许在这里另写一套
  assert.match(latest, /pickLatest\(/, '每产品取最新走共用 pickLatest(组装/混料同一套规则)')

  const arch = methodBody(sync, 'private List<ProcDoc> archivedProcDocs(')
  assert.match(arch, /archived,'N'\) = 'Y'/, '只认已归档')
  assert.match(arch, /update_at/, '「最近归档」读 yj_doc_status.update_at(archived_at 只保首次,不能用)')
  assert.ok(!/archived_at/.test(arch), '不许用 archived_at 判新旧(仅首次归档写入)')

  const newer = methodBody(sync, 'private static boolean newer(')
  assert.match(newer, /archivedAt\(\)/, '归档时间优先')
})

test('④ 取数端(MixBomService)不再按烧结类型优先,同产品多张时取最新', () => {
  assert.ok(!/烧结类型\],N''\) = N'烧结工艺清单'/.test(mixBom), '取数排序里不许再「烧结工艺清单优先」')
  const body = methodBody(mixBom, 'public Map<String,Doc> ofProducts(')
  assert.match(body, /ORDER BY MAX\(ISNULL\(b\.\[版本号\]/, '遗留多张时按版本号倒序 = 取最新那张')
  // 有效清单口径不变:未作废 + 未停用 + 没被「删除单据」作废
  assert.match(body, /状态\],N'启用'\) <> N'停用'/, '停用的清单不参与取数')
  assert.match(body, /s\.canceled = 'Y'/, '被「删除单据」作废的清单不参与取数')
})

test('⑤ 烧结工艺清单保持现在不变:本次没动 RD_MOLD_PROC / RD_X_SINTER 的归档与取数入口', () => {
  // 唯一归档入口仍是 markArchived → syncSinterProc(没有新增「只允最新归档」的硬闸,
  // 否则用户重新归档旧版本单会被静默跳过,BOM 停在旧配方上还查不出原因)
  const body = methodBody(sync, 'public Map<String, Object> syncSinterProc(')
  assert.ok(!/isNewest|isLatest|拒绝归档|skipBecauseOlder/.test(body), '归档入口不许加「比最新旧就不写」的闸')
  // 两个面板码都还在(烧结工艺清单 / X烧结工艺清单)
  assert.match(sync, /PANEL_MOLD_PROC = "RD_MOLD_PROC"/, '烧结工艺清单面板码不变')
  assert.match(sync, /PANEL_X_SINTER = "RD_X_SINTER"/, 'X烧结工艺清单面板码不变')
})
