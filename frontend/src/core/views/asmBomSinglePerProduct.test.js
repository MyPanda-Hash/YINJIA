/**
 * asmBomSinglePerProduct.test.js —— 组装物料清单「一个产品(同工序)只留一张」
 *
 * 【需求来源】用户 2026-12-08 口径(原话):
 *   「组装物料清单是金蝶同步的吗?混料和组装要同步,保证扫码领料的时候,生成的领料单
 *    根据的bom是最新的bom。多个bom不能取旧版。」
 *
 * 【定下来的口径】
 *   ① 组装与混料同口径:同产品(**同工序**,领料取数按 工序='组装')只有一张清单;
 *   ② 归档写完后把同产品同工序的其它活清单**作废**(只写 yj_doc_status.canceled='Y',行数据留档);
 *   ③ 存量回填改成「每产品最近归档那张源单」,不再逐张全跑(否则谁最后遍历谁赢,与"最新"无关);
 *   ④ **取数排序不动**:`WorkOrderBomService.standardOf` 仍按 未停用 → 默认BOM=是 → 版本号 →
 *      单号 挑一张 —— 这样单张化前后扫码领料取到的 BOM **内容不变**(保留的正是它会选的那张)。
 *
 * 【为什么用源码断言】后端 Java 逻辑,真跑一遍要起 Spring + 造归档单 + 走审批流。
 *   这里钉住的是最容易被人顺手改回去的四件事:定位不唯一(不调作废)、作废改成物理删、
 *   回填逐张贪最后一张、取数排序被"顺手改成按版本号优先"。
 *   (2026-12-08 另有服务层 E2E:`tools/archive/_asm-bom-single-20261208/AsmBomDedupeProbe.java`,
 *   在测试账套造两张清单 + 一张已归档组装工艺清单,断言同步后活清单只剩 1 张。)
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (rel) => readFileSync(new URL(`../../../../backend/src/main/java/com/yinjia/mes/${rel}`, import.meta.url), 'utf8')
const sync = read('service/ProcBomArchiveSyncService.java')
const bomSvc = read('service/WorkOrderBomService.java')
const migration = readFileSync(new URL('../../../../tools/migrate-asm-bom-single-per-product-20261208.sql', import.meta.url), 'utf8')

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

test('① 组装归档写完要把同产品同工序的多余清单作废', () => {
  const body = methodBody(sync, 'public Map<String, Object> syncAsmProc(')
  assert.match(body, /cancelOtherAsmDocs\s*\(/, '归档覆盖后要作废同产品其它清单(与混料同口径)')
  // 覆盖 = 只删「本次目标单」的旧行,再按产品不整片删(那等于换料)
  assert.match(body, /DELETE FROM \[bs_asm_bom\] WHERE \[单据编号\] = \?/, '只按单据编号删本单旧行,不许按产品整片删')
})

test('② 作废走 yj_doc_status 软删,且只动 工序=组装 的清单', () => {
  const cancel = methodBody(sync, 'private int cancelOtherAsmDocs(')
  assert.match(cancel, /MERGE\s+yj_doc_status/i, '作废走 yj_doc_status(与面板「删除单据」同口径)')
  assert.match(cancel, /canceled = 'Y'/, '置 canceled=Y')
  assert.match(cancel, /'ASM_BOM'/, '面板码必须是 ASM_BOM')
  assert.match(cancel, /工序\], N'组装'\) = N'组装'/, '只作废同工序(领料取数按 工序=组装),别的工序不误伤')
  assert.ok(!/DELETE\s+FROM\s+\[?bs_asm_bom\]?/i.test(cancel), '不许物理删行 —— 作废是软删留档')
})

test('③ 存量回填组装侧也按「每产品最近归档那张」,不逐张跑', () => {
  const body = methodBody(sync, 'public Map<String, Object> backfillArchived(')
  assert.match(body, /latestAsmByProduct\s*\(/, '组装回填要先按产品归组取最新')
  assert.ok(!/archivedDocs\(PANEL_ASM_PROC\)/.test(body), '不许再逐张回填(顺序决定谁赢不是「最新」)')

  const latest = methodBody(sync, 'private Map<String, ProcDoc> latestAsmByProduct(')
  assert.match(latest, /PANEL_ASM_PROC/, '只认组装工艺清单')
  assert.match(latest, /pickLatest\(/, '取最新走共用 pickLatest(与混料同一套规则)')
  // 组装侧按字面精确匹配:不剥 -tb(带不带 -tb 属于不同产品,与烧结侧不同)
  assert.ok(!/baseProductCode/.test(latest), '组装侧不剥 -tb(见文档「排查清单」:字面精确匹配)')
})

test('④ 扫码领料取数排序不动:仍按 未停用 → 默认BOM=是 → 版本号 → 单号', () => {
  const body = methodBody(bomSvc, 'private Map<String,Bom> standardBoms(')
  assert.match(body, /默认BOM,N''\) = N'是' THEN 0 ELSE 1 END/, '默认BOM 仍是第一判据(单张化保留的就是它)')
  assert.match(body, /b\.版本号 DESC/, '其次版本号倒序 = 取最新版本')
  assert.match(body, /b\.单据编号 DESC/, '同版本再按单号倒序,保证确定性')
  assert.match(body, /状态,N'启用'\) <> N'停用'/, '停用清单不参与取数')
  assert.match(body, /s\.canceled = 'Y'/, '被「删除单据」作废的清单不参与取数')
})

test('⑤ 存量迁移:按 产品编码+工序 分组只留一张,作废走状态位并带自检', () => {
  assert.match(migration, /PARTITION BY 产品编码, 工序/, '分组键 = 产品编码 + 工序')
  assert.match(migration, /ORDER BY is_off ASC, is_dft DESC, ver DESC, 单据编号 DESC/, '保留哪张与领料取数同序')
  assert.match(migration, /MERGE dbo\.yj_doc_status/i, '作废走 yj_doc_status')
  assert.match(migration, /cancel_by = N'migration\(组装清单只保留一张\)'/, 'cancel_by 可追溯')
  assert.ok(!/DELETE\s+FROM\s+dbo\.bs_asm_bom/i.test(migration), '迁移不许物理删 BOM 行')
  assert.match(migration, /RAISERROR/, '末尾要三态自检(仍有重复 ⇒ 报错)')
})
